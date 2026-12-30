import { NextRequest } from 'next/server';
import { z } from 'zod';
import { getCurrentUser, verifyCsrf } from '@/lib/auth';
import { audit, fail, getClientIp, ok, rateLimit, tooMany } from '@/lib/http';
import { notifyStaff } from '@/lib/notifications';
import { createRefundRequest, RefundError } from '@/lib/refunds';
import { logError } from '@/lib/logger';

export const dynamic = 'force-dynamic';

export async function POST(request: NextRequest, context: { params: Promise<{ id: string }> }) {
  const user = await getCurrentUser();
  if (!user) return fail('Sign in first.', 401);
  if (!verifyCsrf(request)) return fail('Cross-site request blocked.', 403);
  const limited = await rateLimit(`refund-request:${user.id}`, 5, 30 * 60 * 1000);
  if (!limited.allowed) return tooMany(limited.retryAfter);
  const { id } = await context.params;
  const parsed = z.object({ reason: z.string().trim().min(5).max(1000), amountUsd: z.number().positive().max(1_000_000).optional().nullable() }).safeParse(await request.json().catch(() => null));
  if (!parsed.success) return fail(parsed.error.issues[0]?.message ?? 'Describe why you need a refund.', 422);
  try {
    const result = await createRefundRequest({ userId: user.id, orderId: id, reason: parsed.data.reason, amountUsd: parsed.data.amountUsd ?? null, ip: getClientIp(request) });
    await notifyStaff({ title: 'New refund request', body: `${user.name} requested a $${result.amountUsd.toFixed(2)} refund for order ${result.orderNumber}.`, type: 'WARNING', link: '/admin/refunds' });
    await audit({ userId: user.id, action: 'refund.requested', entity: 'RefundRequest', entityId: result.id, metadata: { orderNumber: result.orderNumber, amountUsd: result.amountUsd }, ip: getClientIp(request) });
    return ok({ id: result.id, refundNumber: result.refundNumber, amountUsd: result.amountUsd, status: result.status });
  } catch (error) {
    if (error instanceof RefundError) return fail(error.message, error.status);
    logError("refund.request", error);
    return fail('Could not submit the refund request. Try again.', 500);
  }
}
