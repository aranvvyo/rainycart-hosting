import { NextRequest } from 'next/server';
import { z } from 'zod';
import { getCurrentUser, verifyCsrf } from '@/lib/auth';
import { audit, fail, getClientIp, ok, rateLimit, tooMany } from '@/lib/http';
import { notifyStaff } from '@/lib/notifications';
import { requestWithdrawal, WalletError } from '@/lib/wallet';
import { enqueueEmail } from '@/lib/email-queue';
import { withdrawalUpdateEmail } from '@/lib/email-templates';
import { logError } from '@/lib/logger';

export const dynamic = 'force-dynamic';

const schema = z.object({
  amountUsd: z.number().positive().max(100000),
  payoutMethod: z.enum(['upi', 'bank', 'usdt', 'crypto']),
  payoutDetails: z.record(z.string().max(300)).refine((value) => Object.keys(value).length > 0 && Object.values(value).some((v) => v.trim().length > 0), 'Enter payout details.'),
  idempotencyKey: z.string().trim().min(4).max(80).optional().nullable(),
});

export async function POST(request: NextRequest) {
  const user = await getCurrentUser();
  if (!user) return fail('Sign in to request a withdrawal.', 401);
  if (!verifyCsrf(request)) return fail('Cross-site request blocked.', 403);
  if (!user.emailVerifiedAt) return fail('Verify your email before requesting a withdrawal.', 403);
  const limited = await rateLimit(`wallet-withdraw:${user.id}`, 5, 30 * 60 * 1000);
  if (!limited.allowed) return tooMany(limited.retryAfter);
  const parsed = schema.safeParse(await request.json().catch(() => null));
  if (!parsed.success) return fail(parsed.error.issues[0]?.message ?? 'Check the withdrawal request.', 422);
  // Idempotency: same key returns the existing withdrawal instead of holding funds twice.
  if (parsed.data.idempotencyKey) {
    const { prisma } = await import('@/lib/prisma');
    const existing = await prisma.walletTransaction.findUnique({ where: { txRef: `withdrawal:key:${user.id}:${parsed.data.idempotencyKey}` } });
    if (existing) return ok({ duplicate: true, transaction: { id: existing.id, amountUsd: Number(existing.amountUsd), balanceUsd: Number(existing.balanceAfterUsd) } });
  }
  try {
    const result = await requestWithdrawal({
      userId: user.id,
      amountUsd: parsed.data.amountUsd,
      payoutMethod: parsed.data.payoutMethod,
      payoutDetails: parsed.data.payoutDetails,
      ip: getClientIp(request),
    });
    await notifyStaff({
      title: 'Withdrawal request',
      body: `${user.name} (${user.email}) requested a $${parsed.data.amountUsd.toFixed(2)} withdrawal by ${parsed.data.payoutMethod}.`,
      type: 'WARNING',
      link: '/admin/withdrawals',
    });
    await enqueueEmail({
      to: user.email,
      content: withdrawalUpdateEmail({ name: user.name, amount: `$${parsed.data.amountUsd.toFixed(2)} USD`, status: 'PENDING', method: parsed.data.payoutMethod }),
      idempotencyKey: `withdrawal-request:${result.withdrawal.id}`,
    });
    await audit({ userId: user.id, action: 'wallet.withdrawal_requested', entity: 'WalletWithdrawal', entityId: result.withdrawal.id, metadata: { amountUsd: parsed.data.amountUsd, payoutMethod: parsed.data.payoutMethod }, ip: getClientIp(request) });
    return ok(result, 201);
  } catch (error) {
    if (error instanceof WalletError) return fail(error.message, error.status);
    logError("wallet.withdraw", error);
    return fail('Could not submit the withdrawal request.', 500);
  }
}
