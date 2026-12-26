/** Pure email configuration helpers. No server-only import, so they can be tested directly. Values are never logged. */

/** Sender used when EMAIL_FROM is not set. Resend only delivers from this address to the account owner. */
export const DEFAULT_EMAIL_FROM = 'Swappy Hosting <onboarding@resend.dev>';

/**
 * Accepted key names, in priority order: EMAIL_API_KEY (the documented name) then RESEND_API_KEY (legacy).
 * Only the variable NAME is ever logged, never the value.
 */
export function emailApiKeySource(): 'EMAIL_API_KEY' | 'RESEND_API_KEY' | null {
  if (process.env.EMAIL_API_KEY?.trim()) return 'EMAIL_API_KEY';
  if (process.env.RESEND_API_KEY?.trim()) return 'RESEND_API_KEY';
  return null;
}

/** Resolved Resend API key for server-side use. Never return this to a client or log it. */
export function emailApiKey(): string | null {
  const source = emailApiKeySource();
  return source ? (process.env[source] || '').trim() : null;
}

/** Sender address exactly as configured, or the default. Used by sendEmail and the diagnostics checks. */
export function emailFrom(): string {
  return process.env.EMAIL_FROM?.trim() || DEFAULT_EMAIL_FROM;
}

/** Why transactional email is unavailable, using variable names only. Null when configured. */
export function emailNotConfiguredReason(): string | null {
  const selected = (process.env.EMAIL_PROVIDER || 'resend').trim().toLowerCase();
  if (selected !== 'resend') return 'EMAIL_PROVIDER is set to something other than "resend"';
  if (!emailApiKeySource()) return 'no API key variable is set (expected EMAIL_API_KEY)';
  return null;
}
