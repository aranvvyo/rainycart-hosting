import { NextRequest } from 'next/server';
import { z } from 'zod';
import {
  getCurrentUser,
  hashPassword,
  PASSWORD_MAX_LENGTH,
  PASSWORD_MIN_LENGTH,
  SESSION_COOKIE,
  validatePassword,
  verifyCsrf,
  verifyPassword,
} from '@/lib/auth';
import { sha256 } from '@/lib/crypto';
import { audit, fail, getClientIp, ok, rateLimit, tooMany } from '@/lib/http';
import { prisma } from '@/lib/prisma';
import { cookies } from 'next/headers';

export const dynamic = 'force-dynamic';

const schema = z.object({
  currentPassword: z.string().min(1).max(200),
  newPassword: z.string().min(PASSWORD_MIN_LENGTH).max(PASSWORD_MAX_LENGTH),
});

export async function POST(request: NextRequest) {
  const user = await getCurrentUser();
  if (!user) return fail('Sign in first.', 401);
  if (!verifyCsrf(request)) return fail('Cross-site request blocked.', 403);
  const limited = await rateLimit(`password:${user.id}`, 6, 10 * 60 * 1000);
  if (!limited.allowed) return tooMany(limited.retryAfter);
  const parsed = schema.safeParse(await request.json().catch(() => null));
  if (!parsed.success) return fail('Enter your current password and a new password.', 422);
  const policyError = validatePassword(parsed.data.newPassword);
  if (policyError) return fail(policyError, 422);
  if (parsed.data.currentPassword === parsed.data.newPassword) return fail('Choose a password that is different from your current one.', 422);
  const valid = await verifyPassword(parsed.data.currentPassword, user.passwordHash);
  if (!valid) return fail('Your current password is incorrect.', 400);
  const passwordHash = await hashPassword(parsed.data.newPassword);
  const store = await cookies();
  const currentHash = sha256(store.get(SESSION_COOKIE)?.value ?? '');
  await prisma.$transaction([
    prisma.user.update({ where: { id: user.id }, data: { passwordHash } }),
    prisma.session.deleteMany({ where: { userId: user.id, tokenHash: { not: currentHash } } }),
  ]);
  await audit({ userId: user.id, action: 'account.password_changed', entity: 'User', entityId: user.id, ip: getClientIp(request) });
  return ok({ changed: true });
}
