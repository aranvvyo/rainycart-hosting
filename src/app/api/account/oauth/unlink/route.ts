import { NextRequest } from 'next/server';
import { z } from 'zod';
import { getCurrentUser, verifyCsrf } from '@/lib/auth';
import { audit, fail, getClientIp, ok, rateLimit, tooMany } from '@/lib/http';
import { unlinkOAuthProvider } from '@/lib/oauth';

export const dynamic = 'force-dynamic';

const schema = z.object({ provider: z.enum(['google', 'discord']) });

/** Removes a linked Google or Discord sign-in. Refused when it is the only remaining sign-in method. */
export async function POST(request: NextRequest) {
  const user = await getCurrentUser();
  if (!user) return fail('Sign in first.', 401);
  if (!verifyCsrf(request)) return fail('Cross-site request blocked.', 403);
  const limited = await rateLimit(`oauth-unlink:${user.id}`, 10, 15 * 60 * 1000);
  if (!limited.allowed) return tooMany(limited.retryAfter);

  const parsed = schema.safeParse(await request.json().catch(() => null));
  if (!parsed.success) return fail('Choose Google or Discord.', 422);

  const result = await unlinkOAuthProvider(user.id, parsed.data.provider);
  if (!result.ok) {
    if (result.reason === 'last_method') {
      return fail('Set a password before removing your last sign-in method.', 409);
    }
    return fail('That sign-in method is not linked to your account.', 404);
  }
  await audit({
    userId: user.id,
    action: 'account.oauth_unlinked',
    entity: 'User',
    entityId: user.id,
    metadata: { provider: parsed.data.provider },
    ip: getClientIp(request),
  });
  return ok({ unlinked: parsed.data.provider });
}
