import { NextRequest } from 'next/server';
import { cookies } from 'next/headers';
import { z } from 'zod';
import { getCurrentUser, SESSION_COOKIE, verifyCsrf } from '@/lib/auth';
import { sha256 } from '@/lib/crypto';
import { confirmEmailChange } from '@/lib/email-change';
import { audit, fail, getClientIp, ok, rateLimit, tooMany } from '@/lib/http';

export const dynamic = 'force-dynamic';

const schema = z.object({
  newEmail: z.string().trim().toLowerCase().email().max(200),
  code: z.string().trim().min(4).max(10),
});

/** Confirms an email change with the 6-digit code sent to the new address. */
export async function POST(request: NextRequest) {
  const user = await getCurrentUser();
  if (!user) return fail('Sign in first.', 401);
  if (!verifyCsrf(request)) return fail('Cross-site request blocked.', 403);
  const limited = await rateLimit(`email-confirm:${user.id}`, 10, 30 * 60 * 1000);
  if (!limited.allowed) return tooMany(limited.retryAfter);

  const parsed = schema.safeParse(await request.json().catch(() => null));
  if (!parsed.success) return fail('Enter the 6-digit code from your new email address.', 422);
  const emailLimited = await rateLimit(`email-confirm-address:${parsed.data.newEmail}`, 10, 15 * 60 * 1000);
  if (!emailLimited.allowed) return tooMany(emailLimited.retryAfter);

  const store = await cookies();
  const currentSessionTokenHash = sha256(store.get(SESSION_COOKIE)?.value ?? '');
  const ip = getClientIp(request);
  const result = await confirmEmailChange({
    user: { id: user.id, email: user.email, name: user.name },
    newEmail: parsed.data.newEmail,
    code: parsed.data.code,
    ip,
    currentSessionTokenHash,
  });
  if (!result.ok) {
    return fail(result.error ?? 'Could not confirm the email change.', result.status, result.attemptsLeft !== undefined ? { attemptsLeft: result.attemptsLeft } : undefined);
  }
  await audit({
    userId: user.id,
    action: 'account.email_changed',
    entity: 'User',
    entityId: user.id,
    metadata: { email: result.email },
    ip,
  });
  return ok({ email: result.email, message: result.message });
}
