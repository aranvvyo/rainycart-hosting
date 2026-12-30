import { NextRequest } from 'next/server';
import { z } from 'zod';
import { getViewer } from '@/lib/auth';
import { ALL_BILLING_CYCLE_CODES, CURRENCY_CODES } from '@/lib/constants';
import { fail, getClientIp, isSameOrigin, ok, rateLimit, tooMany } from '@/lib/http';
import { quoteForCheckout, PricingError } from '@/lib/orders';
import { logError } from '@/lib/logger';

export const dynamic = 'force-dynamic';

const schema = z.object({
  productSlug: z.string().min(1).max(120),
  configurationId: z.string().max(60).optional().nullable(),
  addonIds: z.array(z.string().max(60)).max(20).optional(),
  billingCycle: z.enum(ALL_BILLING_CYCLE_CODES as [string, ...string[]]),
  currency: z.enum(CURRENCY_CODES as [string, ...string[]]),
  couponCode: z.string().trim().max(40).optional().nullable(),
  tierId: z.string().trim().max(40).optional().nullable(),
});

export async function POST(request: NextRequest) {
  if (!isSameOrigin(request)) return fail('Cross-site request blocked.', 403);
  const limited = await rateLimit(`quote:${getClientIp(request)}`, 90, 60 * 1000);
  if (!limited.allowed) return tooMany(limited.retryAfter);
  const body = await request.json().catch(() => null);
  const parsed = schema.safeParse(body);
  if (!parsed.success) return fail(parsed.error.issues[0]?.message ?? 'Invalid quote request.', 422);
  try {
    const viewer = await getViewer();
    const result = await quoteForCheckout({
      productSlug: parsed.data.productSlug,
      configurationId: parsed.data.configurationId,
      addonIds: parsed.data.addonIds ?? [],
      billingCycle: parsed.data.billingCycle as 'MONTHLY',
      currency: parsed.data.currency as 'USD',
      couponCode: parsed.data.couponCode,
      tierId: parsed.data.tierId,
      userId: viewer?.id ?? null,
    });
    return ok(result);
  } catch (error) {
    if (error instanceof PricingError) return fail(error.message, 422);
    logError("checkout.quote", error);
    return fail('Could not calculate a quote right now.', 500);
  }
}
