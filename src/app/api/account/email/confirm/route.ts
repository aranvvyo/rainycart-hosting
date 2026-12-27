import { NextRequest } from 'next/server';
import { z } from 'zod';
import { getCurrentUser, verifyCsrf } from '@/lib/auth';
import { sha256 } from '@/lib/crypto';
import { audit, fail, getClientIp, ok, rateLimit, tooMany } from '@/lib/http';
import { prisma } from '@/lib/prisma';

export const dynamic = 'force-dynamic';

/** Confirms a pending email change for the signed-in account using the token from the email link. */
export async function POST(request: NextRequest) {
  const user = await getCurrentUser();
  if (!user) return fail('Sign in first.', 401);
  if (!verifyCsrf(request)) return fail('Cross-site request blocked.', 403);
  const limited = await rateLimit(`email-confirm:${user.id}`, 10, 30 * 60 * 1000);
  if (!limited.allowed) return tooMany(limited.retryAfter);

  const body = await request.json().catch(() => null);
  const parsed = z.object({ token: z.string().min(10).max(300) }).safeParse(body);
  if (!parsed.success) return fail('This confirmation link is missing its token.', 422);

  const row = await prisma.verificationToken.findUnique({ where: { tokenHash: sha256(parsed.data.token) } });
  if (!row || row.type !== 'EMAIL_CHANGE' || row.userId !== user.id || row.usedAt || row.expiresAt < new Date()) {
    return fail('This confirmation link is invalid or has expired. Request a new email change from your profile.', 400);
  }
  const fresh = await prisma.user.findUnique({ where: { id: user.id }, select: { pendingEmail: true } });
  const newEmail = fresh?.pendingEmail;
  if (!newEmail) return fail('There is no pending email change for this account.', 409);
  const taken = await prisma.user.findUnique({ where: { email: newEmail }, select: { id: true } });
  if (taken && taken.id !== user.id) return fail('That email address is already in use.', 409);

  const now = new Date();
  await prisma.$transaction([
    prisma.user.update({ where: { id: user.id }, data: { email: newEmail, emailVerifiedAt: now, pendingEmail: null, pendingEmailRequestedAt: null } }),
    prisma.verificationToken.updateMany({ where: { userId: user.id, type: 'EMAIL_CHANGE', usedAt: null }, data: { usedAt: now } }),
  ]);
  await audit({ userId: user.id, action: 'account.email_changed', entity: 'User', entityId: user.id, ip: getClientIp(request) });
  return ok({ email: newEmail, message: 'Your email address was updated and verified.' });
}
