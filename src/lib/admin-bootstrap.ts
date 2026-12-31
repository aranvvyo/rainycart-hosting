import crypto from 'node:crypto';
import type { PrismaClient } from '@prisma/client';
import { hashPassword } from './password-hash';
import { PASSWORD_MAX_LENGTH, PASSWORD_MIN_LENGTH } from './password-policy';

export const ADMIN_ROLE_KEY = 'SUPER_ADMIN';
/** The initial password follows the same minimum length as the normal password policy. */
export const ADMIN_INITIAL_PASSWORD_MIN_LENGTH = PASSWORD_MIN_LENGTH;

type Env = Record<string, string | undefined>;

export type ParsedBootstrapEnv =
  | { ok: true; email: string; password: string }
  | { ok: false; error: string };

/** Validates required variables before any database connection is opened. */
export function readBootstrapEnv(env: Env = process.env): ParsedBootstrapEnv {
  const email = (env.ADMIN_EMAIL ?? '').trim().toLowerCase();
  // Preferred name is ADMIN_INITIAL_PASSWORD. ADMIN_PASSWORD is accepted as a fallback for older services.
  const password = env.ADMIN_INITIAL_PASSWORD || env.ADMIN_PASSWORD || '';
  if (!email) return { ok: false, error: 'ADMIN_EMAIL is missing.' };
  if (!password) return { ok: false, error: 'ADMIN_INITIAL_PASSWORD (or ADMIN_PASSWORD) is missing.' };
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) return { ok: false, error: 'ADMIN_EMAIL is not a valid email address.' };
  if (password.length < ADMIN_INITIAL_PASSWORD_MIN_LENGTH) {
    return { ok: false, error: `ADMIN_INITIAL_PASSWORD (or ADMIN_PASSWORD) must be at least ${ADMIN_INITIAL_PASSWORD_MIN_LENGTH} characters.` };
  }
  if (password.length > PASSWORD_MAX_LENGTH) {
    return { ok: false, error: `ADMIN_INITIAL_PASSWORD (or ADMIN_PASSWORD) must be no more than ${PASSWORD_MAX_LENGTH} characters.` };
  }
  return { ok: true, email, password };
}

export type BootstrapResult =
  | { ok: true; created: boolean; existing: boolean }
  | { ok: false; error: string; status?: number };

/**
 * Creates one initial SUPER_ADMIN account from ADMIN_EMAIL and ADMIN_INITIAL_PASSWORD (fallback ADMIN_PASSWORD).
 * Idempotent and safe to repeat:
 * - It never creates a second row for the same email.
 * - It never changes the password of an existing account.
 * - It never touches wallets, orders, sessions or any other user.
 */
export async function bootstrapInitialAdmin(
  prisma: PrismaClient,
  env: Env = process.env
): Promise<BootstrapResult> {
  const parsed = readBootstrapEnv(env);
  if (!parsed.ok) return { ok: false, error: parsed.error, status: 503 };

  const role = await prisma.role.findUnique({ where: { key: ADMIN_ROLE_KEY }, select: { id: true, isStaff: true } });
  if (!role) return { ok: false, error: 'SUPER_ADMIN role is missing. Run "npm run db:init-roles -- --apply" first.', status: 503 };
  if (!role.isStaff) return { ok: false, error: 'SUPER_ADMIN role is not marked as staff. Repair the role first.', status: 503 };

  const existing = await prisma.user.findUnique({ where: { email: parsed.email }, include: { role: true } });
  if (existing) {
    if (!existing.role.isStaff) {
      return { ok: false, error: 'This email already belongs to a customer account. Use a different ADMIN_EMAIL.', status: 409 };
    }
    if (existing.status === 'BANNED') {
      return { ok: false, error: 'The existing administrator account is banned. Contact support.', status: 409 };
    }
    // Keep the existing password hash. Only ensure the configured owner has full admin access.
    const needsUpdate =
      existing.roleId !== role.id || existing.status !== 'ACTIVE' || !existing.emailVerifiedAt;
    if (needsUpdate) {
      await prisma.user.update({
        where: { id: existing.id },
        data: { roleId: role.id, status: 'ACTIVE', emailVerifiedAt: existing.emailVerifiedAt ?? new Date() },
      });
    }
    return { ok: true, created: false, existing: true };
  }

  const passwordHash = await hashPassword(parsed.password);
  await prisma.user.create({
    data: {
      name: 'Swappy Admin',
      email: parsed.email,
      passwordHash,
      roleId: role.id,
      status: 'ACTIVE',
      emailVerifiedAt: new Date(),
    },
  });
  return { ok: true, created: true, existing: false };
}

/** True when the configured initial admin account does not exist yet. */
export async function adminBootstrapAvailable(prisma: PrismaClient, env: Env = process.env): Promise<boolean> {
  const parsed = readBootstrapEnv(env);
  if (!parsed.ok) return false;
  const existing = await prisma.user.findUnique({ where: { email: parsed.email }, select: { id: true } });
  return !existing;
}

function constantTimeEqual(a: string, b: string): boolean {
  const left = Buffer.from(a, 'utf8');
  const right = Buffer.from(b, 'utf8');
  if (left.length !== right.length || left.length === 0) return false;
  return crypto.timingSafeEqual(left, right);
}

/** Checks submitted provisioning details against the configured environment without leaking which part failed. */
export function matchesConfiguredAdmin(input: { email: string; password: string }, env: Env = process.env): boolean {
  const parsed = readBootstrapEnv(env);
  if (!parsed.ok) return false;
  const email = input.email.trim().toLowerCase();
  const emailOk = constantTimeEqual(email, parsed.email);
  const passwordOk = constantTimeEqual(input.password, parsed.password);
  return emailOk && passwordOk;
}
