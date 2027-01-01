# Authentication map

Branch: `fix/complete-authentication`. This file lists every customer, staff and admin authentication route, page, API and environment variable.

## Pages

| Path | Area | Purpose |
| --- | --- | --- |
| `/signup` | Customer | Create a customer account. With `SIGNUP_EMAIL_VERIFICATION_ENABLED` on (default), the account is `PENDING` and a 6-digit email code is sent. A correct code activates the account. |
| `/login` | Customer | Customer email and password sign-in. TOTP is required when the account has 2FA enabled. |
| `/register` | Customer | Compatibility redirect to `/signup` (keeps query parameters). |
| `/verify-email` | Customer | Accepts an email verification link token and confirms the email. |
| `/forgot-password` | Customer | Sends a password reset link to the account email. |
| `/reset-password` | Customer | Sets a new password from the reset link. Minimum 8 characters. Does not verify the email or activate a pending account. |
| `/staff/login` | Staff | Staff email and password sign-in. Requires admin console access permission (or an `ADMIN`/`SUPER_ADMIN` role). TOTP is required when enabled. |
| `/staff/signup` | Staff | Restricted provisioning UI. Only a signed-in Super Admin can create a staff invitation. Guests and other roles see a notice. |
| `/staff-login` | Staff | Compatibility redirect to `/staff/login` (keeps `next`). |
| `/staff-invite` | Staff | One-time invitation acceptance page. The invited person sets a password (8+ characters) and the invited role is applied. |
| `/admin/login` | Admin | Admin sign-in page. Exempt from the protected-area redirect. Checks admin access permission. |
| `/admin/signup` | Admin | One-time initial admin bootstrap form (only while the configured admin does not exist), or an invitation acceptance page when `?token=` is present. |
| `/admin/security` | Admin | Signed-in staff page to change password, enable or disable 2FA and review or revoke sessions. |
| `/admin/*` | Admin | All other admin console pages. Guests go to `/admin/login`; signed-in users without admin access go to `/dashboard`. |

Logout is a client action that calls `POST /api/auth/logout`.

## APIs

| Path | Methods | Purpose |
| --- | --- | --- |
| `/api/auth/[...action]` | `POST` | Auth actions, listed below. Every action requires a same-origin request. |
| `/api/auth/bootstrap-admin` | `POST` | One-time initial Super Admin provisioning. Requires submitted details to match `ADMIN_EMAIL` and `ADMIN_INITIAL_PASSWORD` (or fallback `ADMIN_PASSWORD`). Same-origin check and rate limit. Never overwrites an existing password and never promotes a customer. |
| `/api/admin-auth/accept-invite` | `POST` | Accepts a staff invitation token and sets the new staff password. Same-origin check and rate limit. |
| `/api/auth/oauth/google/start`, `/api/auth/oauth/discord/start` | `GET` | Starts Google or Discord sign-in (or account linking with `mode=link`). Random server-side state, PKCE S256, HttpOnly state cookie, IP rate limit. |
| `/api/auth/oauth/google/callback`, `/api/auth/oauth/discord/callback` | `GET` | Checks state and PKCE, requires a verified provider email, creates or links a customer, and issues a normal `rc_session`. Staff/admin accounts, unverified local accounts and accounts with MFA enabled are refused. Redirects carry only short error codes. |
| `/api/account/email` | `POST` | Starts an email change. Sends a 6-digit code to the new address and a notice to the old address. |
| `/api/account/email/confirm` | `POST` | Confirms an email change with the code sent to the new address. Updates the email, revokes other sessions and notifies the old address. |
| `/api/account/oauth/unlink` | `POST` | Unlinks Google or Discord. Refused when it would leave no way to sign in. |

### `/api/auth/[...action]` actions

| Action | Purpose | Limits and checks |
| --- | --- | --- |
| `register` | Creates a customer account and sends a sign-up code, or resumes a pending registration with the same password. | IP rate limit (8/hour). Password policy 8+ characters. Neutral response for existing accounts. |
| `verify-otp` | Verifies a `REGISTER` or `EMAIL_VERIFY` 6-digit code. Correct `REGISTER` code activates the account, marks the email verified and creates a session. Correct `EMAIL_VERIFY` code marks the email verified. | IP and account rate limits (10 per 15 minutes). 5-minute expiry, 5 attempts, single use, hashed code. `LOGIN` purpose is rejected (see Login decision). |
| `resend-otp` | Sends a new `REGISTER` or `EMAIL_VERIFY` code. | IP and account rate limits. 60-second resend cooldown. Neutral response for unknown or ineligible accounts. |
| `login` | Password sign-in for customers and staff. Checks `staffOnly` with `canAccessAdmin`. Enforces TOTP when `twoFactorEnabled`. Enforces lockout. Creates the `rc_session` cookie. | IP and account rate limits. 5 failed attempts in 15 minutes lock the account. Same error for wrong password and unknown email. |
| `logout` | Deletes the current session row and clears the `rc_session` cookie. | Same-origin check. |
| `verify-email` | Confirms an email from a verification link token (hashed in the database, single use, expiry). | Hashed token lookup. |
| `resend-verification` | Sends an `EMAIL_VERIFY` code to the signed-in user. | Signed-in user only. 3 per 15 minutes. |
| `forgot-password` | Creates a hashed reset token (60-minute expiry) and emails a reset link. | IP rate limit 5 per 30 minutes. Same response for existing and unknown emails. |
| `reset-password` | Sets a new password from a valid reset token. Deletes sessions and unused codes. Never changes `emailVerifiedAt` or `status`. | IP rate limit 10 per 30 minutes. Password policy 8+ characters. Single-use token. |
| `2fa/setup` | Creates a TOTP secret for the signed-in user. | Signed-in user only. 6 per 15 minutes. Refused when 2FA is already enabled. |
| `2fa/enable` | Confirms the first TOTP code and turns on 2FA. | Signed-in user only. Requires a valid TOTP code. |
| `2fa/disable` | Turns off 2FA after confirming the account password. | Signed-in user only. 5 per 15 minutes. Requires the current password. |

## Code and token rules

- Codes are 6 random digits from a cryptographically secure generator.
- Only an HMAC-SHA256 hash of the code is stored. Comparison uses a timing-safe function.
- Expiry, attempt limit and resend cooldown are enforced on the server.
- A correct code is single use and is consumed in a locked database transaction.
- A failed delivery invalidates the code and clears the cooldown.
- Reset and invite tokens are random 32-byte tokens. Only the SHA-256 hash is stored.
- Reset links expire in 60 minutes. Email verification links expire in 60 minutes. Invite links expire in 72 hours.
- Reset and email verification links claim their token with a conditional update inside a transaction, so two concurrent requests cannot both use one link.
- No code, reset link or invite link is returned to the browser, in an API response or in page HTML. The old development-only fields were removed in commit `195a24a` and a source guard test keeps them out.
- On a password reset the account email stays unverified and a pending account stays pending.

## Email provider

- The only real provider is Resend through `sendEmail` in `src/lib/email.ts` (`EMAIL_PROVIDER=resend`). `EMAIL_PROVIDER=none` disables email. `EMAIL_PROVIDER=console` writes messages to server logs and is refused in production, so it can never be set on a reachable deployment.
- Delivery is reported as successful only when Resend returns a message ID.
- Temporary failures (429, 5xx, network, timeout) are retried with backoff and guarded by a circuit breaker. Permanent failures (bad key, bad sender, rejected request, missing message ID) are not retried.
- Failure types: `not_configured`, `invalid_sender`, `invalid_api_key`, `rate_limited`, `provider_rejected`, `provider_unavailable`, `invalid_response`, `network_error`, `timeout`, `circuit_open`.
- Callers get a fixed safe error message. The raw provider message is kept in server memory only for logs (redacted) and is never sent to the browser.
- Logs record status, failure type, recipient domain and a redacted provider message. Codes and tokens are never logged.
- Tests install a capture hook with `__setEmailCaptureForTests` from `src/lib/email.ts`. No application code calls it, it throws in production, and it is not reachable over HTTP.

## Session and access rules

- Session token: random 32 bytes. Only the SHA-256 hash is stored in the database.
- Cookie `rc_session`: `HttpOnly`, `SameSite=Lax`, `Secure` when `NODE_ENV=production`, path `/`.
- Expired sessions do not authenticate. Banned or suspended accounts are rejected by the session resolver.
- `ADMIN` and `SUPER_ADMIN` roles get admin console access. Other staff roles need the `admin.access` permission.
- Administrator management (`/api/admin/admins*` and the `/admin/admins` page) is Super Admin only.
- Admin pages call `requireAdminPage`. Admin APIs call `guard` in `src/lib/admin-rbac.ts`.
- All state-changing auth APIs call `isSameOrigin` (Origin/Referer host check).

## Environment variables

| Name | Purpose |
| --- | --- |
| `SIGNUP_EMAIL_VERIFICATION_ENABLED` | Customer sign-up email code. Only the exact value `false` turns it off. Default is on. Does not affect login 2FA or password reset. Must not be `false` on Production unless the owner decides. |
| `EMAIL_PROVIDER` | `resend` sends through Resend. `console` writes emails (including codes) to logs and is allowed only outside production. `none` disables email. |
| `EMAIL_API_KEY` | Resend API key. |
| `RESEND_API_KEY` | Legacy alias for `EMAIL_API_KEY`. |
| `EMAIL_FROM` | Sender address on a verified Resend domain. Required in production. `resend.dev` is a sandbox sender and only delivers to the Resend account owner. |
| `EMAIL_API_BASE_URL` | Test-only override of the Resend API base URL. Ignored in production. |
| `EMAIL_TIMEOUT_MS`, `EMAIL_MAX_ATTEMPTS`, `EMAIL_RETRY_BASE_MS` | Optional email timeout, retry count and backoff tuning. |
| `OTP_EXPIRY_SECONDS` | Code lifetime in seconds (default 300, range 60 to 1800). |
| `OTP_RESEND_COOLDOWN` | Seconds before another code can be sent (default 60, range 15 to 600). |
| `OTP_MAX_ATTEMPTS` | Wrong-code attempts before a code is invalid (default 5, range 3 to 10). |
| `OTP_PEPPER` | Optional HMAC pepper for code hashes. Falls back to `ENCRYPTION_KEY`. Required in production through one of the two names. |
| `ENCRYPTION_KEY` | Encrypts TOTP secrets and stored provider keys. Also used as OTP pepper fallback. |
| `APP_URL` | Public base URL used in emails, reset links and invite links. |
| `GOOGLE_CLIENT_ID`, `GOOGLE_CLIENT_SECRET` | Google OAuth client. Callback URL: `${APP_URL}/api/auth/oauth/google/callback`. |
| `DISCORD_CLIENT_ID`, `DISCORD_CLIENT_SECRET` | Discord OAuth app. Callback URL: `${APP_URL}/api/auth/oauth/discord/callback`. |
| `ADMIN_EMAIL` | Email for one-time initial Super Admin provisioning. |
| `ADMIN_INITIAL_PASSWORD` | Initial password for provisioning (minimum 8 characters). |
| `ADMIN_PASSWORD` | Fallback name for the initial password on older services. |
| `DATABASE_URL` | PostgreSQL connection string. |
| `CRON_SECRET` | Bearer secret for cron routes. Required in production. |
| `UPSTASH_REDIS_REST_URL`, `UPSTASH_REDIS_REST_TOKEN` | Optional shared rate-limit and cache backend. |

## Login code decision

This branch keeps the existing customer and staff login method: email, password and TOTP when 2FA is enabled. Email codes are used for sign-up, email verification and account activation. A `LOGIN` OTP purpose is rejected by the API. Enabling email codes for customer login is an owner decision and is not part of this branch.
