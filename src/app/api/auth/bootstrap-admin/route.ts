import { NextRequest } from 'next/server';
import { z } from 'zod';
import { prisma } from '@/lib/prisma';
import { ADMIN_INITIAL_PASSWORD_MIN_LENGTH, bootstrapInitialAdmin, matchesConfiguredAdmin, readBootstrapEnv } from '@/lib/admin-bootstrap';
import { audit, fail, getClientIp, isSameOrigin, ok, rateLimit, tooMany } from '@/lib/http';
import { logError } from '@/lib/logger';

export const dynamic = 'force-dynamic';

/**
 * One-time initial administrator provisioning from ADMIN_EMAIL / ADMIN_INITIAL_PASSWORD (fallback ADMIN_PASSWORD).
 * The submitted details must match the server environment. Public registration of new
 * administrators is not possible: existing accounts are never recreated or overwritten.
 */
export async function POST(request: NextRequest) {
  if (!isSameOrigin(request)) return fail('Cross-site request blocked.', 403);
  const ip = getClientIp(request);
  const limited = await rateLimit(`bootstrap-admin:${ip}`, 5, 15 * 60 * 1000);
  if (!limited.allowed) return tooMany(limited.retryAfter);

  const parsed = z
    .object({
      email: z.string().trim().toLowerCase().email().max(200),
      password: z.string().min(ADMIN_INITIAL_PASSWORD_MIN_LENGTH).max(200),
    })
    .safeParse(await request.json().catch(() => null));
  if (!parsed.success) return fail('Enter a valid email and password.', 422);

  const config = readBootstrapEnv();
  if (!config.ok) {
    return fail('Initial administrator setup is not configured. Use an invitation or the server provisioning script.', 403);
  }
  if (!matchesConfiguredAdmin(parsed.data)) {
    await audit({ action: 'admin.bootstrap_failed', entity: 'User', metadata: { reason: 'invalid_bootstrap_credentials' }, ip });
    return fail('Email or password is incorrect.', 401);
  }

  try {
    const result = await bootstrapInitialAdmin(prisma);
    if (!result.ok) return fail(result.error, result.status ?? 400);
    await audit({ action: result.created ? 'admin.bootstrap_created' : 'admin.bootstrap_existing', entity: 'User', metadata: { created: result.created }, ip });
    return ok({ created: result.created, redirect: '/admin/login?registered=1' });
  } catch (error) {
    logError('auth.bootstrap_admin_failed', error);
    return fail('Could not provision the administrator account. Try again.', 500);
  }
}
