import { NextRequest } from 'next/server';
import { z } from 'zod';
import { getCurrentUser, verifyCsrf } from '@/lib/auth';
import { audit, fail, getClientIp, ok, rateLimit, tooMany } from '@/lib/http';
import { notify } from '@/lib/notifications';
import { prisma } from '@/lib/prisma';
import { transferWallet, WalletError } from '@/lib/wallet';
import { logError } from '@/lib/logger';

export const dynamic = 'force-dynamic';

const schema = z.object({
  toEmail: z.string().trim().toLowerCase().email().max(200),
  amountUsd: z.number().positive().max(100000),
  note: z.string().trim().max(200).optional().nullable(),
  idempotencyKey: z.string().trim().min(4).max(80).optional().nullable(),
});

export async function POST(request: NextRequest) {
  const user = await getCurrentUser();
  if (!user) return fail('Sign in to transfer wallet funds.', 401);
  if (!verifyCsrf(request)) return fail('Cross-site request blocked.', 403);
  if (!user.emailVerifiedAt) return fail('Verify your email before transferring wallet funds.', 403);
  const limited = await rateLimit(`wallet-transfer:${user.id}`, 10, 10 * 60 * 1000);
  if (!limited.allowed) return tooMany(limited.retryAfter);
  const parsed = schema.safeParse(await request.json().catch(() => null));
  if (!parsed.success) return fail(parsed.error.issues[0]?.message ?? 'Check the transfer details.', 422);
  try {
    const result = await transferWallet({
      fromUserId: user.id,
      toEmail: parsed.data.toEmail,
      amountUsd: parsed.data.amountUsd,
      note: parsed.data.note,
      idempotencyKey: parsed.data.idempotencyKey,
    });
    if (!result.duplicate && result.recipientId) {
      await notify(result.recipientId, {
        title: 'Wallet transfer received',
        body: `You received $${result.amountUsd.toFixed(2)} from ${user.name}${parsed.data.note ? `: ${parsed.data.note}` : '.'}`,
        type: 'SUCCESS',
        link: '/dashboard/wallet',
      });
    }
    await audit({ userId: user.id, action: 'wallet.transferred', entity: 'Wallet', entityId: user.id, metadata: { amountUsd: result.amountUsd, reference: result.reference, duplicate: result.duplicate }, ip: getClientIp(request) });
    const recipient = result.recipientId ? await prisma.user.findUnique({ where: { id: result.recipientId }, select: { id: true, name: true, email: true } }) : null;
    return ok({ ...result, recipient }, result.duplicate ? 200 : 201);
  } catch (error) {
    if (error instanceof WalletError) return fail(error.message, error.status);
    logError("wallet.transfer", error);
    return fail('Could not complete the transfer.', 500);
  }
}
