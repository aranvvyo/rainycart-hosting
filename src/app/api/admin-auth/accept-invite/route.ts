import { NextRequest } from 'next/server';
import { z } from 'zod';
import { acceptAdminInvite, AdminTeamError } from '@/lib/admin-team';
import { fail, getClientIp, isSameOrigin, ok, rateLimit, tooMany } from '@/lib/http';
import { PASSWORD_MAX_LENGTH, PASSWORD_MIN_LENGTH } from '@/lib/password-policy';
import { logError } from '@/lib/logger';

export const dynamic = 'force-dynamic';

export async function POST(request: NextRequest) {
  if (!isSameOrigin(request)) return fail('Cross-site request blocked.', 403);
  const ip = getClientIp(request);
  const limited = await rateLimit(`admin-invite-accept:${ip}`, 10, 15 * 60 * 1000);
  if (!limited.allowed) return tooMany(limited.retryAfter);
  const parsed = z.object({ token: z.string().min(10).max(300), password: z.string().min(PASSWORD_MIN_LENGTH).max(PASSWORD_MAX_LENGTH) }).safeParse(await request.json().catch(() => null));
  if (!parsed.success) return fail('Check the form and try again.', 422);
  try {
    const result = await acceptAdminInvite({ token: parsed.data.token, password: parsed.data.password, ip });
    return ok({ ...result, redirect: '/staff-login' });
  } catch (error) {
    if (error instanceof AdminTeamError) return fail(error.message, error.status);
    logError("admin.invite.accept", error);
    return fail('Could not accept the invitation. Try again.', 500);
  }
}
