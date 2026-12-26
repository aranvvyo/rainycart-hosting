/**
 * Server-side switch for the email verification step during ordinary customer sign-up.
 *
 *   SIGNUP_EMAIL_VERIFICATION_ENABLED=false  -> new customer accounts are created without an email code
 *   SIGNUP_EMAIL_VERIFICATION_ENABLED=true   -> the original email OTP flow (also the default when unset)
 *
 * Fails closed: only the exact value "false" (case-insensitive, trimmed) disables the step.
 * Any other value, including typos and empty strings, keeps verification on.
 *
 * This affects registration only. Login OTP, password reset, staff/admin authentication and
 * MFA are not read from this flag. Accounts created while it is off keep emailVerifiedAt = null,
 * and email-dependent actions (orders, wallet, reseller/affiliate applications) stay blocked
 * until the address is actually verified.
 */
export function signupEmailVerificationEnabled(env: Record<string, string | undefined> = process.env): boolean {
  const raw = env.SIGNUP_EMAIL_VERIFICATION_ENABLED;
  if (raw === undefined) return true;
  return raw.trim().toLowerCase() !== 'false';
}
