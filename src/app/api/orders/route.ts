import { NextRequest } from 'next/server';
import { z } from 'zod';
import { getCurrentUser, verifyCsrf } from '@/lib/auth';
import { BILLING_CYCLE_CODES, CURRENCY_CODES } from '@/lib/constants';
import { fail, getClientIp, ok, rateLimit, tooMany } from '@/lib/http';
import { createOrder, PricingError } from '@/lib/orders';

export const dynamic = 'force-dynamic';

const schema = z.object({
  productSlug: z.string().min(1).max(120),
  configurationId: z.string().max(60).optional().nullable(),
  addonIds: z.array(z.string().max(60)).max(20).optional(),
  billingCycle: z.enum(BILLING_CYCLE_CODES as [string, ...string[]]),
  currency: z.enum(CURRENCY_CODES as [string, ...string[]]),
  location: z.string().max(120).optional().nullable(),
  operatingSystem: z.string().max(120).optional().nullable(),
  gameVersion: z.string().trim().max(30).optional().nullable(),
  couponCode: z.string().trim().max(40).optional().nullable(),
  idempotencyKey: z.string().min(8).max(100).optional().nullable(),
});

export async function POST(request: NextRequest) {
  const user = await getCurrentUser();
  if (!user) return fail('Sign in to place an order.', 401);
  if (!verifyCsrf(request)) return fail('Cross-site request blocked.', 403);
  const limited = rateLimit(`orders:${user.id}`, 15, 60 * 1000);
  if (!limited.allowed) return tooMany(limited.retryAfter);

  const body = await request.json().catch(() => null);
  const parsed = schema.safeParse(body);
  if (!parsed.success) return fail(parsed.error.issues[0]?.message ?? 'Check your order and try again.', 422);
  if (!user.emailVerifiedAt) return fail('Verify your email address before placing an order.', 403);

  try {
    const order = await createOrder({
      userId: user.id,
      productSlug: parsed.data.productSlug,
      configurationId: parsed.data.configurationId,
      addonIds: parsed.data.addonIds ?? [],
      billingCycle: parsed.data.billingCycle as 'MONTHLY',
      currency: parsed.data.currency as 'USD',
      location: parsed.data.location,
      operatingSystem: parsed.data.operatingSystem,
      gameVersion: parsed.data.gameVersion,
      couponCode: parsed.data.couponCode,
      idempotencyKey: parsed.data.idempotencyKey,
      ip: getClientIp(request),
      requireEmailVerified: true,
    });
    return ok(
      {
        order: {
          id: order.id,
          orderNumber: order.orderNumber,
          status: order.status,
          currency: order.currency,
          subtotal: Number(order.subtotal),
          discount: Number(order.discount),
          tax: Number(order.tax),
          total: Number(order.total),
          baseTotalUsd: Number(order.baseTotalUsd),
          exchangeRate: Number(order.exchangeRate),
        },
        invoice: order.invoice
          ? { id: order.invoice.id, invoiceNumber: order.invoice.invoiceNumber, status: order.invoice.status, total: Number(order.invoice.total), currency: order.invoice.currency }
          : null,
      },
      201
    );
  } catch (error) {
    if (error instanceof PricingError) return fail(error.message, 422);
    console.error('[orders:create]', error);
    return fail('Could not create your order. Please try again.', 500);
  }
}
