import { NextRequest } from 'next/server';
import { z } from 'zod';
import { getCurrentUser, verifyCsrf } from '@/lib/auth';
import { startEmailChange } from '@/lib/email-change';
import { audit, fail, getClientIp, ok, rateLimit, tooMany } from '@/lib/http';

export const dynamic = 'force-dynamic';

/** Starts an email change. A 6-digit code goes to the new address; the old address gets a notice. */
export async function POST(request: NextRequest) {
  const user = await getCurrentUser();
  if (!user) return fail('Sign in first.', 401);
  if (!verifyCsrf(request)) return fail('Cross-site request blocked.', 403);
  const limited = await rateLimit(`email-change:${user.id}`, 5, 30 * 60 * 1000);
  if (!limited.allowed) return tooMany(limited.retryAfter);

  const parsed = z
    .object({ newEmail: z.string().trim().toLowerCase().email().max(200) })
    .safeParse(await request.json().catch(() => null));
  if (!parsed.success) return fail('Enter a valid new email address.', 422);

  const ip = getClientIp(request);
  const result = await startEmailChange({ user: { id: user.id, email: user.email, name: user.name }, newEmail: parsed.data.newEmail, ip });
  if (!result.ok) {
    if (result.retryAfterSeconds !== undefined) {
      const response = fail(result.error ?? 'Please wait before requesting another code.', result.status, {
        retryAfterSeconds: result.retryAfterSeconds,
      });
      response.headers.set('Retry-After', String(result.retryAfterSeconds));
      return response;
    }
    return fail(result.error ?? 'Could not start the email change.', result.status);
  }
  await audit({
    userId: user.id,
    action: 'account.email_change_requested',
    entity: 'User',
    entityId: user.id,
    metadata: { pendingEmail: result.pendingEmail },
    ip,
  });
  return ok({ pendingEmail: result.pendingEmail, message: result.message });
}
