import { NextRequest } from 'next/server';
import { cookies } from 'next/headers';
import { z } from 'zod';
import { getCurrentUser, SESSION_COOKIE, verifyCsrf } from '@/lib/auth';
import { sha256 } from '@/lib/crypto';
import { audit, fail, getClientIp, ok } from '@/lib/http';
import { prisma } from '@/lib/prisma';

export const dynamic = 'force-dynamic';

const schema = z.object({ action: z.enum(['revoke-others', 'revoke-session']), sessionId: z.string().optional() });

export async function POST(request: NextRequest) {
  const user = await getCurrentUser();
  if (!user) return fail('Sign in first.', 401);
  if (!verifyCsrf(request)) return fail('Cross-site request blocked.', 403);
  const parsed = schema.safeParse(await request.json().catch(() => null));
  if (!parsed.success) return fail('Invalid session action.', 422);
  const store = await cookies();
  const currentHash = sha256(store.get(SESSION_COOKIE)?.value ?? '');
  if (parsed.data.action === 'revoke-others') {
    const result = await prisma.session.deleteMany({ where: { userId: user.id, tokenHash: { not: currentHash } } });
    await audit({ userId: user.id, action: 'account.sessions_revoked', entity: 'User', entityId: user.id, metadata: { count: result.count }, ip: getClientIp(request) });
    return ok({ revoked: result.count });
  }
  const sessionId = parsed.data.sessionId;
  if (!sessionId) return fail('Session identifier is missing.', 422);
  const session = await prisma.session.findFirst({ where: { id: sessionId, userId: user.id } });
  if (!session) return fail('Session not found.', 404);
  if (session.tokenHash === currentHash) return fail('Use Sign out to end your current session.', 409);
  await prisma.session.delete({ where: { id: session.id } });
  await audit({ userId: user.id, action: 'account.session_revoked', entity: 'Session', entityId: session.id, ip: getClientIp(request) });
  return ok({ revoked: 1 });
}
