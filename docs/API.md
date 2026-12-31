# Swappy Hosting — Backend API Reference

Base URL: `APP_URL` (for example `https://your-domain.example`). All JSON responses use the envelope:

```json
{ "ok": true, "data": { ... } }
```

Errors use:

```json
{ "ok": false, "error": "Human readable message", "code": "optional_machine_code" }
```

## Authentication

### Customer / admin sessions (cookie)

Public auth pages: `/login`, `/signup`, `/forgot-password`, `/reset-password`, `/admin/login`, `/admin/signup`, `/staff/login`, `/staff/signup`, `/staff-invite`. Old paths `/register` and `/staff-login` redirect to the new pages.

- `POST /api/auth/bootstrap-admin` — body `{ "email", "password" }`. One-time initial Super Admin provisioning. The details must match `ADMIN_EMAIL` and `ADMIN_INITIAL_PASSWORD` (fallback `ADMIN_PASSWORD`). The password must be at least 8 characters. Creates the account once with an Argon2id hash; repeats keep the existing account and never change its password. Rate-limited and CSRF-protected.
- `POST /api/auth/register` — body `{ "name", "email", "password" }`. With signup verification on, creates a `PENDING` account and sends a 6-digit email OTP; no session is created until verification. With `SIGNUP_EMAIL_VERIFICATION_ENABLED=false`, creates an `ACTIVE` account and signs in directly (email stays unverified until confirmed).
- `POST /api/auth/verify-otp` — body `{ "email", "code", "purpose": "REGISTER" | "EMAIL_VERIFY" }`. Consumes the OTP once. `REGISTER` activates the account and sets the HTTP-only `rc_session` cookie. `LOGIN` codes are no longer accepted.
- `POST /api/auth/resend-otp` — body `{ "email", "purpose": "REGISTER" }`. Respects the resend cooldown and IP/account rate limits. `LOGIN` codes are no longer accepted.
- `POST /api/auth/login` — body `{ "email", "password", "token"?, "remember"?, "staffOnly"? }`. Password only (Argon2id; legacy bcrypt rehashes). Sets the HTTP-only `rc_session` cookie directly and returns `{ user, redirect }` (`/admin` for staff, `/dashboard` for customers). No email OTP is sent or required. TOTP is still required when 2FA is enabled. Failed attempts are rate-limited and 5 failures in 15 minutes lock the account temporarily. Mutations must send an `Origin` (or `Referer`) matching `APP_URL`/host (CSRF check).
- `POST /api/auth/logout`, `/api/auth/resend-verification`, `/api/auth/forgot-password`, `/api/auth/reset-password`, `/api/auth/2fa/setup`, `/api/auth/2fa/enable`, `/api/auth/2fa/disable`. `/api/auth/resend-verification` sends an `EMAIL_VERIFY` OTP and returns `{ email, otpRequired, sent, cooldown, retryAfterSeconds, expiresInSeconds? }`. It never returns the code or a link.
- `PATCH /api/account/preferences`, `POST /api/account/password`, `GET/DELETE /api/account/sessions`.

### Reseller API keys

Header: `X-API-Key: rcr_live_<48 hex chars>`.
Keys are generated with `POST /api/reseller/keys` (cookie session + `Origin`). Only a SHA-256 hash is stored; the plaintext key is shown once. Keys have scopes: `read`, `orders`, `services`.

## Rate limits and error codes

| Area | Limit |
| --- | --- |
| Login | 10 attempts / 15 min per IP+email |
| Register | 8 / hour per IP |
| Checkout quote | 90 / min per IP |
| Orders | 15 / min per user |
| Wallet top-up | 10 / 5 min per user |
| Withdrawal request | 5 / 30 min per user |
| Wallet transfer | 10 / 10 min per user |
| Admin API mutations | 120 / min per admin |
| Reseller API | `Reseller.rateLimitPerMinute` DB-backed per key per minute |
| Reseller orders per month | `Reseller.monthlyOrderLimit` |
| Service actions | 40–90 / min per user per service |

Status codes: `400` bad request / business rule, `401` not authenticated, `402` insufficient funds, `403` forbidden / disabled feature / CSRF / bad scope, `404` not found, `409` conflict / invalid state, `422` validation error, `429` rate limited (`Retry-After` header), `500` server error, `502` upstream provider error, `503` gateway not configured.

## Customer wallet

Balances are stored in USD minor units (`balanceMinor`, integer cents) and mirrored to the legacy `balanceUsd` column. Every movement creates a balanced `LedgerTransaction` with DEBIT and CREDIT `LedgerEntry` rows. `txRef` is unique for idempotency. Customers can never set their own balance; only verified payments, verified refunds, renewals, withdrawals, transfers or admin adjustments move funds.

### `GET /api/wallet`

Session auth. Returns balance in minor and USD units, recent transactions, withdrawals, ledger reconciliation status and capability flags.

```json
{
  "ok": true,
  "data": {
    "balanceMinor": "1250",
    "balanceUsd": 12.5,
    "currency": "USD",
    "recentTransactions": [
      { "id": "cm...", "type": "DEPOSIT", "amountUsd": 12.5, "amountMinor": "1250", "balanceAfterUsd": 12.5, "balanceAfterMinor": "1250", "description": "Wallet top-up · RC-2612-ABC123", "reference": "RC-2612-ABC123", "txRef": "topup:cm...", "createdAt": "..." }
    ],
    "capabilities": { "transfersEnabled": false, "withdrawalsEnabled": false, "minWithdrawalUsd": 10, "autoRenewEnabled": true, "graceDays": 3 },
    "reconciliation": { "ok": true, "ledgerMinor": "1250", "differenceMinor": "0" }
  }
}
```

### `GET /api/wallet/transactions?page=1&limit=50`

Paginated wallet history: `{ transactions: [...], total }`.

### `POST /api/wallet/withdraw`

Session + CSRF + verified email. Requires `wallet.withdrawalsEnabled` (Admin → Settings). Funds are held immediately with a `WITHDRAWAL` debit; admin reject refunds them with a `WITHDRAWAL_REFUND` credit.

```json
{ "amountUsd": 25, "payoutMethod": "upi", "payoutDetails": { "upiId": "name@bank" } }
```

`payoutMethod`: `upi | bank | usdt | crypto`. Payout details are AES-256-GCM encrypted at rest.

### `POST /api/wallet/transfer`

Session + CSRF + verified email. Requires `wallet.transfersEnabled`. Transfers between customer wallets in one atomic transaction, with both wallet rows locked in deterministic order. `idempotencyKey` makes retries safe.

```json
{ "toEmail": "customer@example.com", "amountUsd": 10.5, "note": "Refund split", "idempotencyKey": "transfer-001" }
```

### `POST /api/wallet/topup`

Starts a payment for a wallet top-up order (existing endpoint). Body: `{ "amountUsd": 10, "currency": "INR", "gateway": "famgateway" | "nowpayments", "idempotencyKey"?: "..." }`. The wallet is credited only after a verified server-side settlement.

## Checkout and orders

### `POST /api/checkout/quote`

Public (session optional). Body: `productSlug`, `configurationId?`, `addonIds?`, `billingCycle`, `currency`, `couponCode?`. Server recomputes prices, FX, cycle discounts and coupon rules. Cycles: `HOURLY`, `DAILY`, `MONTHLY`, `QUARTERLY`, `SEMIANNUAL`, `ANNUAL`; hourly/daily are accepted only when the product's `supportedCycles` includes them.

### `GET /api/orders`

Session auth. Lists the customer's own orders with items, invoice, services and payments.

### `POST /api/orders`

Session + CSRF + verified email. Body: `productSlug`, `configurationId?`, `addonIds?`, `billingCycle`, `currency`, `location?`, `operatingSystem?`, `gameVersion?`, `couponCode?`, `idempotencyKey?`. Prices are never accepted from the client. Returns `201` with order + invoice.

### `POST /api/orders/{id}/pay`

Session + CSRF. Body `{ "gateway": "wallet" | "famgateway" | "nowpayments" }`. Wallet payment debits the ledger and settles atomically. FamGateway returns UPI checkout details; NOWPayments returns a hosted crypto invoice URL. Never trust a browser redirect as payment proof.

### `GET /api/orders/{id}/status`

Session auth. Polls server-side reconciliation for pending FamGateway payments; returns order/payment status. NOWPayments settlements happen only on signed IPN.

## Services

- `GET /api/services/{id}/{metrics|activity|console|backups|startup|files?directory=/}`
- `POST /api/services/{id}/{power|command|reinstall|backups-create|backups-delete|startup-variable|cancel|renew|reveal}`
- `renew` accepts `{ "method": "wallet" }` and debits the wallet ledger with idempotency key `renew:<serviceId>:<dueAtISO>`.

## Reseller API (`/api/v1/reseller`)

Authentication: `X-API-Key`. Every call is logged in `ApiLog` with `resellerId`/`apiKeyId`, increments key usage counters and is rate limited per minute.

| Method | Path | Scope | Description |
| --- | --- | --- | --- |
| GET | `/products` | read | Wholesale catalogue, configurations, add-on pricing |
| GET | `/products/{slug}` | read | Product details, locations, OS list, hourly/daily/monthly wholesale prices |
| POST | `/orders` | orders | Create wholesale order, debit reseller ledger, queue provisioning |
| GET | `/orders` | read | List own reseller orders |
| GET | `/orders/{id}` | read | Order status, items, services, payments |
| GET | `/services` | read | List own reseller services |
| GET | `/services/{id}` | read | Service detail + renewal history |
| POST | `/services/{id}/renew` | services | Renew from reseller wallet (idempotent per request key and period) |
| POST | `/services/{id}/cancel` | services | Request cancellation |
| GET | `/usage` | read | Wallet ledger, profit, limits, customers, recent orders |
| GET | `/customers` | read | Aggregated end customers from reseller orders |

Example order:

```bash
curl -X POST "$APP_URL/api/v1/reseller/orders" \
  -H "X-API-Key: rcr_live_..." -H "Content-Type: application/json" \
  -d '{"productSlug":"minecraft-java","configurationId":"...","billingCycle":"MONTHLY","customerEmail":"buyer@example.com","customerName":"Buyer","idempotencyKey":"order-001"}'
```

```json
{
  "ok": true,
  "data": {
    "alreadyProcessed": false,
    "wholesaleDiscountPercent": 15,
    "order": { "id": "cm...", "orderNumber": "RC-2612-ABC123", "status": "PAID", "baseTotalUsd": 41.74, "resellerRetailUsd": 49.1, "resellerProfitUsd": 7.36, "services": [] }
  }
}
```

Reseller wallet movements are recorded in `ResellerTransaction` (minor units, unique `txRef`, negative balances blocked, row locked). Reseller profit is computed at order time (retail quote minus wholesale price) and backfilled for older orders by the `SYNC_RESELLERS` job.

## Admin API (`/api/admin/*`)

Cookie session + staff permission (`admin.access` plus the section permission) + CSRF for mutations. Sensitive provider fields are never returned by admin read APIs.

### Read endpoints

- `GET /api/admin/products`, `suppliers`, `pterodactyl`, `gateways`, `currency`, `coupons`, `affiliates`, `resellers`
- `GET /api/admin/customers?q=&page=&limit=` — customer list with wallet balances, order/service counts (safe fields only)
- `GET /api/admin/orders?status=&resellerId=&limit=`, `services`, `invoices`
- `GET /api/admin/transactions?status=&gateway=&limit=` (alias `/payments`)
- `GET /api/admin/wallets`, `GET /api/admin/wallets/{userId}` (transactions + ledger entries)
- `GET /api/admin/withdrawals?status=`, `webhooks`, `audit-logs`, `api-logs`, `jobs?status=`, `reseller-keys`
- `GET /api/admin/reports` — gross USD revenue, payments, breakdowns by gateway/currency/month, order/service status counts, reseller count, wallet liability, affiliate commissions, top products

### Mutation actions

- Products: `POST /api/admin/products`, `POST /api/admin/products/{id}/configurations`, `/addons`, `PATCH /api/admin/products/{id}`, `DELETE /api/admin/products/{id}` (archive).
- Suppliers: `POST`, `PATCH`, `POST /api/admin/suppliers/{id}/test`.
- Pterodactyl: `POST /api/admin/pterodactyl`, `PATCH`, `DELETE`, `POST /{id}/test`, `POST /{id}/sync`.
- Orders: `POST /api/admin/orders/{id}/retry` (provisioning), `/cancel`, `/refund-wallet`.
- Services: `POST /api/admin/services/{id}/{activate|suspend|unsuspend|terminate|reinstall|sync}`.
- Wallets: `POST /api/admin/wallets/{userId}/adjust` — body `{ "amountUsd": 10, "description": "reason" }`; requires reason, posts double-entry ledger, blocks negative balances, audits admin id.
- Withdrawals: `POST /api/admin/withdrawals/{id}/{approve|reject|mark-paid}` with optional `adminNote`.
- Payments: `POST /api/admin/payments/{id}/reconcile` (FamGateway server verification only).
- Webhooks: `POST /api/admin/webhooks/{id}/retry` (FamGateway re-verification).
- Jobs: `POST /api/admin/jobs/{id}/retry`, `POST /api/admin/cron/run` (schedule periodic jobs and process queue).
- Reseller keys: `POST /api/admin/reseller-keys/{id}/revoke`.
- Diagnostics: `POST /api/admin/diagnostics/run` — see below.
- Coupons, affiliates, resellers, customers, tickets, gateways, currency, settings (`PATCH /api/admin/settings`).

### Credential diagnostics

`POST /api/admin/diagnostics/run` tests FamGateway, NOWPayments, all Pterodactyl panels and email credentials without creating or changing business records. It requires `settings.manage`, CSRF protection and a limit of 10 runs per minute per admin. Optional body: `{ "targets": ["famgateway", "nowpayments", "pterodactyl", "email"] }` (default: all).

Every probe is a read-only `GET`:

- FamGateway: `GET /api/verify-order.php` with a fake diagnostic order id; checks that the API key is accepted.
- NOWPayments: `GET /v1/currencies` with the API key; checks that the key is accepted. The IPN secret cannot be verified without a provider-sent IPN, so it is reported as saved but unverified.
- Pterodactyl: `GET /api/application/servers?per_page=1` and, when saved, `GET /api/client/account`. Panel state is not changed.
- Email: `GET https://api.resend.com/domains` to validate `RESEND_API_KEY` and check that the `EMAIL_FROM` domain is verified. No test email is sent.

Response: `{ ranAt, readOnly: true, note, results: [{ target, enabled, configured, ok, checks: [{ name, status, message, httpStatus, durationMs }] }] }`. `status` is `ok`, `warning`, `failed` or `not_configured`. Failed checks include the exact HTTP status and provider error message. API keys and secrets are never returned and are redacted from messages. Each run writes an audit log entry with the check summaries.

Wallet-related settings in `PATCH /api/admin/settings`: `walletTransfersEnabled`, `walletWithdrawalsEnabled`, `minWithdrawalUsd`, `autoRenewEnabled`, `graceDays`.

## Webhooks

### FamGateway — `POST /api/webhooks/famgateway`

- Header `X-FamGateway-Signature`: hex HMAC-SHA256 of the raw request body using the configured FamGateway API key.
- After signature verification the handler calls `GET /verify-order.php?order_id=...` server-to-server. An order settles only when that response says paid and the amount matches.
- Duplicate event IDs are de-duplicated in `Webhook` (`@@unique([provider, eventId])`).
- Amount mismatch sets payment `UNDERPAID`; no order activation.

### NOWPayments — `POST /api/webhooks/nowpayments`

- Header `x-nowpayments-sig`: hex HMAC-SHA512 of the compact, deeply key-sorted JSON payload using the IPN secret.
- Only `payment_status: "finished"` with matching USD settle amount settles. `partially_paid` sets `UNDERPAID`. `failed`, `refunded`, `expired` map to local statuses; `waiting/confirming/confirmed/sending` are recorded but ignored for settlement.
- Crypto transaction records store pay currency, amounts, tx hash, pay address and raw payload for reconciliation.

Both routes are idempotent and run queued jobs only after `200`.

## Cron and operations

Bearer secret: `Authorization: Bearer $CRON_SECRET` for `/api/cron/renewals`, `/api/cron/worker` (GET/POST) and `GET /api/metrics`. `GET /api/health` reports database reachability/latency, Redis state, open circuit breakers and email-provider configuration. `GET /api/metrics` requires `CRON_SECRET` or an admin session and reports P50/P95/P99 latency, error rates, cache hit ratio, job counts and database latency.

Reseller list endpoints support `limit` (max 100) and cursor pagination (`cursor` from `pageInfo.nextCursor`) plus filters: `GET /api/v1/reseller/orders` (`status`), `GET /api/v1/reseller/services` (`status`). Catalog API responses are cached in Redis/memory for 60 seconds and invalidated on admin product/settings changes.

`/api/cron/worker` schedules periodic jobs idempotently and processes the queue:
`PROVISION_ORDER`, `SYNC_SERVICE`, `SYNC_ALL_SERVICES`, `RECONCILE_PAYMENTS`, `RETRY_WEBHOOKS`, `RENEWAL_CYCLE`, `SYNC_RESELLERS`, `CLEANUP`.

Workers claim rows with `FOR UPDATE SKIP LOCKED`, recover stale `PROCESSING` locks after 10 minutes, retry with exponential backoff (30s, 60s, 120s… max 1h), and move exhausted jobs to `FAILED` + `deadLetterAt` with a staff notification.

## Provider integration requirements

| Provider | Needed to go live |
| --- | --- |
| FamGateway | Merchant API key entered in Admin → Payment Gateways; webhook URL configured to `${APP_URL}/api/webhooks/famgateway`. Webhooks verify with the API key. |
| NOWPayments | API key + IPN secret in Admin → Cryptocurrency; IPN callback `${APP_URL}/api/webhooks/nowpayments`. |
| Pterodactyl | Panel URL, Application API key, optional Client API key in Admin → Pterodactyl Panels; run Test then Sync; map products to location/nest/egg. |
| Datalix | Official API documentation (base URL, auth, create/suspend/terminate/reinstall endpoints and schemas) and merchant credentials. Not supplied → manual fulfilment only; no endpoints invented. |
| Email | `RESEND_API_KEY`, `EMAIL_FROM` for transactional mail. |
| Exchange rates | Public `open.er-api.com` feed; admin can override rates. |
