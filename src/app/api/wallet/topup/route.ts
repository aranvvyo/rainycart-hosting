import { NextRequest } from 'next/server';
import { z } from 'zod';
import { getCurrentUser, verifyCsrf } from '@/lib/auth';
import { CURRENCY_CODES, type CurrencyCode } from '@/lib/constants';
import { audit, fail, getClientIp, idempotencyKeyFrom, ok, rateLimit, tooMany } from '@/lib/http';
import { createWalletTopupOrder, PricingError } from '@/lib/orders';
import { PaymentError, startPayment } from '@/lib/payments/service';
import { getFamGatewayConfig, getNowPaymentsConfig } from '@/lib/settings';
import { logError } from '@/lib/logger';

export const dynamic = 'force-dynamic';

const schema = z.object({
  amountUsd: z.number().min(1, 'Minimum top-up is $1.').max(100000, 'Maximum top-up is $100,000.'),
  currency: z.enum(CURRENCY_CODES as [string, ...string[]]),
  gateway: z.enum(['famgateway', 'nowpayments']),
  idempotencyKey: z.string().max(100).optional().nullable(),
});

export async function POST(request: NextRequest) {
  const user = await getCurrentUser();
  if (!user) return fail('Sign in to add funds.', 401);
  if (!verifyCsrf(request)) return fail('Cross-site request blocked.', 403);
  if (!user.emailVerifiedAt) return fail('Verify your email address before adding wallet funds.', 403);
  const limited = await rateLimit(`wallet-topup:${user.id}`, 10, 5 * 60 * 1000);
  if (!limited.allowed) return tooMany(limited.retryAfter);
  const parsed = schema.safeParse(await request.json().catch(() => null));
  if (!parsed.success) return fail(parsed.error.issues[0]?.message ?? 'Check the top-up amount.', 422);
  const idempotencyKey = idempotencyKeyFrom(request, parsed.data.idempotencyKey ?? null);
  if ((request.headers.get('idempotency-key') || parsed.data.idempotencyKey) && !idempotencyKey) {
    return fail('Idempotency-Key must be between 8 and 100 characters.', 422);
  }

  if (parsed.data.gateway === 'famgateway') {
    const config = await getFamGatewayConfig();
    if (!config.enabled || !config.configured) return fail('UPI payments through FamGateway are not enabled yet. Choose another payment method or contact support.', 409);
  } else {
    const config = await getNowPaymentsConfig();
    if (!config.enabled || !config.configured) return fail('Cryptocurrency payments are not enabled yet. Choose another payment method or contact support.', 409);
  }

  try {
    const order = await createWalletTopupOrder({
      userId: user.id,
      amountUsd: Math.round(parsed.data.amountUsd * 100) / 100,
      currency: parsed.data.currency as CurrencyCode,
      idempotencyKey: idempotencyKey ? `topup:${user.id}:${idempotencyKey}` : null,
    });
    const instructions = await startPayment(user, order.id, parsed.data.gateway, { idempotencyKey: idempotencyKey ? `pay:${user.id}:${idempotencyKey}` : null });
    await audit({ userId: user.id, action: 'wallet.topup_started', entity: 'Order', entityId: order.id, metadata: { amountUsd: parsed.data.amountUsd, gateway: parsed.data.gateway }, ip: getClientIp(request) });
    return ok({ orderId: order.id, orderNumber: order.orderNumber, instructions });
  } catch (error) {
    if (error instanceof PricingError) return fail(error.message, 422);
    if (error instanceof PaymentError) return fail(error.message, error.status);
    logError("wallet.topup", error);
    return fail('Could not start the top-up. Please try again.', 500);
  }
}
