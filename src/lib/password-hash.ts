import { hash as argon2Hash, verify as argon2Verify, type Algorithm } from '@node-rs/argon2';
import bcrypt from 'bcryptjs';

/**
 * Shared password hashing used by login, signup, password reset and scripts/create-admin.ts.
 * Keep this file free of "server-only" and Next.js imports so command-line scripts can use
 * exactly the same Argon2id parameters as the app.
 */
export const ARGON2_OPTIONS = {
  algorithm: 2 as Algorithm, // Argon2id
  memoryCost: 19_456, // 19 MiB, OWASP minimum for Argon2id
  timeCost: 2,
  parallelism: 1,
  outputLen: 32,
};

/** New passwords use Argon2id. */
export async function hashPassword(password: string): Promise<string> {
  return argon2Hash(password, ARGON2_OPTIONS);
}

export function passwordNeedsRehash(hash: string): boolean {
  return !hash.startsWith('$argon2id$');
}

/** Verifies Argon2id hashes and legacy bcrypt hashes. */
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
