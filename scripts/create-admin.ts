/**
 * Secure, idempotent admin bootstrap.
 *
 *   ADMIN_EMAIL=you@example.com ADMIN_PASSWORD='...' npm run admin:create
 *
 * - Reads ADMIN_EMAIL and ADMIN_PASSWORD from environment variables only.
 * - Hashes the password with the same Argon2id settings the app uses for login.
 * - Upserts exactly one user row: SUPER_ADMIN role, ACTIVE, email verified.
 * - Never changes any other user, wallet or customer data.
 * - Never prints the email or password. Output is only success or a failure reason.
 *
 * Safe to run repeatedly. Re-running updates only the same admin user row.
 * Nothing in this script should run against production without the owner's approval.
 */
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import { PrismaClient } from '@prisma/client';
import { hashPassword } from '../src/lib/password-hash';
import { PASSWORD_MAX_LENGTH, PASSWORD_MIN_LENGTH } from '../src/lib/password-policy';

export const ADMIN_ROLE_KEY = 'SUPER_ADMIN';

type Env = Record<string, string | undefined>;

export type ParsedBootstrapEnv =
  | { ok: true; email: string; password: string }
  | { ok: false; error: string };

/** Validates required variables before any database connection is opened. */
export function readBootstrapEnv(env: Env = process.env): ParsedBootstrapEnv {
  const email = (env.ADMIN_EMAIL ?? '').trim().toLowerCase();
  const password = env.ADMIN_PASSWORD ?? '';
  if (!email) return { ok: false, error: 'ADMIN_EMAIL is missing.' };
  if (!password) return { ok: false, error: 'ADMIN_PASSWORD is missing.' };
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) return { ok: false, error: 'ADMIN_EMAIL is not a valid email address.' };
  if (password.length < PASSWORD_MIN_LENGTH) {
    return { ok: false, error: `ADMIN_PASSWORD must be at least ${PASSWORD_MIN_LENGTH} characters.` };
  }
  if (password.length > PASSWORD_MAX_LENGTH) {
    return { ok: false, error: `ADMIN_PASSWORD must be no more than ${PASSWORD_MAX_LENGTH} characters.` };
  }
  return { ok: true, email, password };
}

export type BootstrapResult = { ok: true } | { ok: false; error: string };

/**
 * Creates or updates one SUPER_ADMIN account. Idempotent: keyed by the lowercased email.
 * Does not touch two-factor settings, sessions, wallets or any other row.
 */
export async function bootstrapAdmin(env: Env = process.env, options: { prisma?: PrismaClient } = {}): Promise<BootstrapResult> {
  const parsed = readBootstrapEnv(env);
  if (!parsed.ok) return parsed;

  const prisma = options.prisma ?? new PrismaClient();
  const ownsClient = !options.prisma;
  try {
    const role = await prisma.role.findUnique({ where: { key: ADMIN_ROLE_KEY }, select: { id: true, isStaff: true } });
    if (!role) return { ok: false, error: 'SUPER_ADMIN role is missing. Run "npm run db:init-roles -- --apply" first.' };
    if (!role.isStaff) return { ok: false, error: 'SUPER_ADMIN role is not marked as staff. Repair the role before creating the admin.' };

    const passwordHash = await hashPassword(parsed.password);
    const now = new Date();
    await prisma.user.upsert({
      where: { email: parsed.email },
      create: {
        name: 'Swappy Admin',
        email: parsed.email,
        passwordHash,
        roleId: role.id,
        status: 'ACTIVE',
        emailVerifiedAt: now,
      },
      update: {
        passwordHash,
        roleId: role.id,
        status: 'ACTIVE',
        emailVerifiedAt: now,
      },
    });
    return { ok: true };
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
        console.log('Admin bootstrap succeeded.');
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
