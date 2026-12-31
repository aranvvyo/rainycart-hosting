/**
 * Secure, idempotent initial admin provisioning.
 *
 *   ADMIN_EMAIL=you@example.com ADMIN_INITIAL_PASSWORD='...' npm run admin:create
 *
 * - Reads ADMIN_EMAIL and ADMIN_INITIAL_PASSWORD from environment variables only.
 *   ADMIN_PASSWORD is accepted as a fallback for older services.
 * - The password must be at least 8 characters.
 * - Hashes the password with the same Argon2id settings the app uses for login.
 * - Creates one SUPER_ADMIN account: ACTIVE and email verified.
 * - Never overwrites an existing account's password.
 * - Never changes any other user, wallet or customer data.
 * - Never prints the email or password. Output is only success or a failure reason.
 */
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import { PrismaClient } from '@prisma/client';
import { bootstrapInitialAdmin, readBootstrapEnv } from '../src/lib/admin-bootstrap';

export { ADMIN_ROLE_KEY, readBootstrapEnv } from '../src/lib/admin-bootstrap';

export async function bootstrapAdmin(
  env: Record<string, string | undefined> = process.env,
  options: { prisma?: PrismaClient } = {}
): Promise<{ ok: true; created: boolean; existing: boolean } | { ok: false; error: string }> {
  const parsed = readBootstrapEnv(env);
  if (!parsed.ok) return parsed;
  const prisma = options.prisma ?? new PrismaClient();
  const ownsClient = !options.prisma;
  try {
    const result = await bootstrapInitialAdmin(prisma, env);
    if (!result.ok) return { ok: false, error: result.error };
    return { ok: true, created: result.created, existing: result.existing };
  } catch {
    // Do not echo database errors: they can contain connection strings or row values.
    return { ok: false, error: 'Database update failed.' };
  } finally {
    if (ownsClient) await prisma.$disconnect().catch(() => null);
  }
}

const isMain = process.argv[1] ? pathToFileURL(path.resolve(process.argv[1])).href === import.meta.url : false;

if (isMain) {
  bootstrapAdmin()
    .then((result) => {
      if (result.ok) {
        console.log(result.created ? 'Admin bootstrap succeeded: initial administrator created.' : 'Admin bootstrap succeeded: existing administrator kept; password was not changed.');
      } else {
        console.error(`Admin bootstrap failed: ${result.error}`);
        process.exitCode = 1;
      }
    })
    .catch(() => {
      console.error('Admin bootstrap failed: unexpected error.');
      process.exitCode = 1;
    });
}
