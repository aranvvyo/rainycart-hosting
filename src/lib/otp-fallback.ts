/**
 * TEMPORARY email-OTP fallback for one configured customer account.
 *
 * Used only while transactional email is not delivering codes. It never replaces
 * password verification, never applies to staff roles, and never applies to any
 * email other than OTP_FALLBACK_EMAIL. Everything is read from server-side
 * environment variables. Nothing here is sent to the browser or written to logs.
 *
 * To disable: set OTP_FALLBACK_ENABLED=false (or delete the variable) and redeploy.
 *
 * Environment (Production scope only):
 *   OTP_FALLBACK_ENABLED     "true" to allow the fallback at all
 *   OTP_FALLBACK_EMAIL       the single customer email allowed to use it
 *   OTP_FALLBACK_CODE        six-digit temporary code
 *   OTP_FALLBACK_EXPIRES_AT  ISO-8601 timestamp after which the fallback stops working
 */
import crypto from 'node:crypto';

export type FallbackConfig = {
  email: string;
  codeDigest: Buffer;
  expiresAt: Date;
};

export type FallbackUser = {
  email: string;
  isStaff: boolean;
  status: string;
};

export type FallbackDecision = { allowed: boolean; reason: string };

function digest(value: string): Buffer {
  return crypto.createHash('sha256').update(value).digest();
}

/** Returns null unless the fallback is explicitly enabled and fully and correctly configured. */
export function readFallbackConfig(env: NodeJS.ProcessEnv = process.env): FallbackConfig | null {
  if (env.OTP_FALLBACK_ENABLED !== 'true') return null;
  const email = (env.OTP_FALLBACK_EMAIL || '').trim().toLowerCase();
  const code = (env.OTP_FALLBACK_CODE || '').trim();
  const expiresRaw = (env.OTP_FALLBACK_EXPIRES_AT || '').trim();
  if (!email || !email.includes('@')) return null;
  if (!/^\d{6}$/.test(code)) return null;
  const expiresAt = expiresRaw ? new Date(expiresRaw) : null;
  if (!expiresAt || Number.isNaN(expiresAt.getTime())) return null;
  return { email, codeDigest: digest(code), expiresAt };
}

/**
 * Decides whether the fallback may verify this request. Every check must pass.
 * The caller has already checked the password against the stored hash.
 */
export function evaluateFallback(input: {
  config: FallbackConfig | null;
  requestEmail: string;
  code: string;
  now: Date;
  user: FallbackUser | null;
  passwordOk: boolean;
}): FallbackDecision {
  const { config, requestEmail, code, now, user, passwordOk } = input;
  if (!config) return { allowed: false, reason: 'disabled' };
  if (requestEmail.trim().toLowerCase() !== config.email) return { allowed: false, reason: 'email_not_allowed' };
  if (now.getTime() >= config.expiresAt.getTime()) return { allowed: false, reason: 'expired' };
  if (!user) return { allowed: false, reason: 'no_user' };
  if (user.email.toLowerCase() !== config.email) return { allowed: false, reason: 'email_mismatch' };
  if (user.isStaff) return { allowed: false, reason: 'staff_account' };
  if (user.status === 'SUSPENDED') return { allowed: false, reason: 'suspended' };
  if (!passwordOk) return { allowed: false, reason: 'password_mismatch' };
  const presented = digest(code.trim());
  if (!crypto.timingSafeEqual(presented, config.codeDigest)) return { allowed: false, reason: 'code_mismatch' };
  return { allowed: true, reason: 'ok' };
}
