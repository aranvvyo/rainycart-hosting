import 'server-only';
import { cookies } from 'next/headers';
import { cache } from 'react';
import bcrypt from 'bcryptjs';
import { hash as argon2Hash, verify as argon2Verify, type Algorithm } from '@node-rs/argon2';
import type { Role, User } from '@prisma/client';
import { prisma } from './prisma';
import { randomToken, sha256, timingSafeEqualString } from './crypto';
import { isSameOrigin } from './http';
import type { PermissionKey, RoleKey } from './constants';

export const SESSION_COOKIE = 'rc_session';
const SESSION_DAYS = 30;

export type AuthUser = User & {
  role: Role & { permissions: { permission: { key: string } }[] };
};

export type SafeUser = Omit<AuthUser, 'passwordHash' | 'twoFactorSecret'>;

export function toSafeUser(user: AuthUser): SafeUser {
  const { passwordHash: _passwordHash, twoFactorSecret: _twoFactorSecret, ...safe } = user;
  return safe;
}

const ARGON2_OPTIONS = {
  algorithm: 2 as Algorithm, // Argon2id
  memoryCost: 19_456, // 19 MiB, OWASP minimum for Argon2id
  timeCost: 2,
  parallelism: 1,
  outputLen: 32,
};

/** New passwords use Argon2id. Existing bcrypt hashes stay valid and are upgraded on next login. */
export async function hashPassword(password: string): Promise<string> {
  return argon2Hash(password, ARGON2_OPTIONS);
}

export function passwordNeedsRehash(hash: string): boolean {
  return !hash.startsWith('$argon2id$');
}

export async function verifyPassword(password: string, hash: string): Promise<boolean> {
  if (!hash) return false;
  try {
    if (hash.startsWith('$argon2')) return await argon2Verify(hash, password);
    if (hash.startsWith('$2')) return await bcrypt.compare(password, hash);
  } catch {
    return false;
  }
  return false;
}

// Password policy lives in password-policy.ts; re-exported so existing imports keep working.
export { PASSWORD_MAX_LENGTH, PASSWORD_MIN_LENGTH, validatePassword } from './password-policy';

/** Resolves a raw session token to an active user. Sessions for banned or suspended users are rejected. */
export async function resolveSessionUser(token: string | null | undefined): Promise<AuthUser | null> {
  if (!token) return null;
  const session = await prisma.session.findUnique({
    where: { tokenHash: sha256(token) },
    include: {
      user: {
        include: {
          role: { include: { permissions: { include: { permission: true } } } },
        },
      },
    },
  });
  if (!session || session.expiresAt <= new Date()) return null;
  if (session.user.status !== 'ACTIVE') return null;
  return session.user;
}

/** Reads the session cookie and resolves the active user with role permissions. */
export async function getCurrentUser(): Promise<AuthUser | null> {
  const store = await cookies();
  return resolveSessionUser(store.get(SESSION_COOKIE)?.value);
}

/** Memoised version for Server Components. */
export const getViewer = cache(async (): Promise<AuthUser | null> => getCurrentUser());

export async function createSession(
  userId: string,
  meta: { ip?: string | null; userAgent?: string | null; remember?: boolean } = {}
): Promise<{ token: string; expiresAt: Date }> {
  const token = randomToken(32);
  const expiresAt = new Date(Date.now() + SESSION_DAYS * 86400000);
  await prisma.session.create({
    data: {
      tokenHash: sha256(token),
      csrfToken: randomToken(16),
      userId,
      expiresAt,
      ip: meta.ip ?? null,
      userAgent: meta.userAgent?.slice(0, 300) ?? null,
    },
  });
  const store = await cookies();
  store.set(SESSION_COOKIE, token, {
    httpOnly: true,
    sameSite: 'lax',
    secure: process.env.NODE_ENV === 'production',
    path: '/',
    // "Remember me" off keeps a browser-session cookie; the DB session expiry still applies.
    ...(meta.remember === false ? {} : { expires: expiresAt }),
  });
  return { token, expiresAt };
}

export async function destroyCurrentSession(): Promise<void> {
  const store = await cookies();
  const token = store.get(SESSION_COOKIE)?.value;
  if (token) {
    await prisma.session.deleteMany({ where: { tokenHash: sha256(token) } });
  }
  store.delete(SESSION_COOKIE);
}

export function roleKey(user: Pick<AuthUser, 'role'>): RoleKey {
  return user.role.key as RoleKey;
}

export function isStaff(user: AuthUser | null): boolean {
  return Boolean(user && user.role.isStaff);
}

export function permissionKeys(user: AuthUser): string[] {
  if (user.role.key === 'SUPER_ADMIN') return ['*'];
  return user.role.permissions.map((p) => p.permission.key);
}

export function can(user: AuthUser | null, permission: PermissionKey | string): boolean {
  if (!user) return false;
  const keys = permissionKeys(user);
  return keys.includes('*') || keys.includes(permission);
}

export function canAccessAdmin(user: AuthUser | null): boolean {
  return Boolean(user && user.role.isStaff && can(user, 'admin.access'));
}

/** Returns true when a cookie-authenticated mutation came from our own origin. */
export function verifyCsrf(request: Request): boolean {
  return isSameOrigin(request);
}

/** Constant-time compare used for API keys and webhook signatures. */
export function safeEqual(a: string, b: string): boolean {
  return timingSafeEqualString(a, b);
}
