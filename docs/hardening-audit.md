# Production Hardening Audit

Branch: `feat/production-hardening` (base `feat/swappy-dashboard-payment-ui`)
Date: 2026-12-29
Scope: audit only for Step 1. No code was changed before this file was written.

## 1.1 `NEXT_PUBLIC_` secrets

Search: `NEXT_PUBLIC_` across the repository.

Result: **0 matches.** No public build-time variable exists, and no secret is exposed through `NEXT_PUBLIC_`.

## 1.2 Raw SQL queries

Search: `$queryRaw`, `$executeRaw`, `$queryRawUnsafe`, `$executeRawUnsafe`.

Result: **No unsafe raw query exists.** Every raw query uses a tagged template with parameters, not string concatenation.

| File | Line | Query | Safe? |
| --- | --- | --- | --- |
| `src/lib/health.ts` | 28 | `SELECT 1` | Yes (static) |
| `src/lib/refunds.ts` | 102, 116 | `SELECT id ... WHERE id = ${...} FOR UPDATE` | Yes (parameter) |
| `src/lib/jobs.ts` | 87, 89 | recovery UPDATE (static) and `LIMIT ${limit}` | Yes (parameter) |
| `src/lib/provisioning/index.ts` | 38 | `SELECT id ... WHERE id = ${orderId} FOR UPDATE` | Yes (parameter) |
| `src/lib/renewals.ts` | 75 | `SELECT id ... WHERE id = ${input.serviceId} FOR UPDATE` | Yes (parameter) |
| `src/lib/admin-team.ts` | 102 | `SELECT id ... WHERE id = ${invite.id} FOR UPDATE` | Yes (parameter) |
| `src/lib/otp.ts` | 166 | row lock with parameters | Yes (parameter) |
| `src/lib/reseller.ts` | 125, 369 | row locks with parameters | Yes (parameter) |
| `src/lib/orders.ts` | 280, 540 | coupon UPDATE and order lock with parameters | Yes (parameter) |
| `src/lib/wallet.ts` | 75, 326, 393 | row locks with parameters | Yes (parameter) |
| `src/app/api/admin/[...path]/route.ts` | 1347 | `SELECT id ... WHERE id = ${orderId} FOR UPDATE` | Yes (parameter) |
| `src/app/api/metrics/route.ts` | 39 | `SELECT 1` | Yes (static) |
| `src/app/api/health/route.ts` | 15 | `SELECT 1` | Yes (static) |

## 1.3 Session cookie (`rc_session`)

File: `src/lib/auth.ts` (`SESSION_COOKIE`, `createSession`).

| Attribute | Value |
| --- | --- |
| HttpOnly | `true` |
| Secure | `process.env.NODE_ENV === 'production'` |
| SameSite | `lax` |
| Path | `/` |
| Lifetime | 30 days in the DB session; browser cookie gets `expires` unless `remember === false` (session cookie) |

All required attributes are already present. Lifetime is unchanged.

## 1.4 Password hashing

File: `src/lib/auth.ts` (`ARGON2_OPTIONS`), package `@node-rs/argon2`.

| Parameter | Value | OWASP minimum | Meets |
| --- | --- | --- | --- |
| Algorithm | Argon2id (`algorithm: 2`) | Argon2id | Yes |
| Memory | 19,456 KiB (19 MiB) | 19 MiB | Yes |
| Iterations (time cost) | 2 | 2 | Yes |
| Parallelism | 1 | 1 | Yes |
| Output length | 32 bytes | - | Yes |

Legacy bcrypt hashes still verify and are rehashed to Argon2id on successful login.

## 1.5 API routes, role checks and rate limits

`auth` = resolves the signed-in user; `role` = checks `can(...)`, `isStaff`, or reseller key scope; `limit` = calls `rateLimit(...)`; `csrf` = verifies origin; `key` = reseller API key; `cron` = `CRON_SECRET`; `sig` = signed webhook.

| Route | Role / auth | Rate limit |
| --- | --- | --- |
| `account/avatar` POST/DELETE | auth (self) | Yes (10 / 10 min) |
| `account/avatar/[userId]` GET | auth + owner or staff | No (read only) |
| `account/email` POST | auth + CSRF | Yes |
| `account/email/confirm` POST | auth + CSRF | Yes |
| `account/password` POST | auth + CSRF | Yes |
| `account/preferences` POST | auth + CSRF | No |
| `account/sessions` DELETE | auth + CSRF | No |
| `admin/[...path]` GET | auth + `can(PERMISSION_FOR)` | **Missing (fixed in Step 3)** |
| `admin/[...path]` POST/PATCH/DELETE | auth + CSRF + `can(PERMISSION_FOR)` + Super Admin rule for admins | Yes (120 / min) |
| `admin/products/[id]/image` POST/DELETE | auth + `products.manage` + CSRF | Yes (30 / 10 min) |
| `admin-auth/accept-invite` POST | invite token + CSRF | Yes |
| `affiliate/apply` POST | auth + CSRF | Yes |
| `auth/[...action]` POST | per-action; login/register/OTP/reset/2FA | Yes (login, register, resend-otp, verify-otp, forgot, reset, resend-verification, 2FA) |
| `checkout/quote` POST | optional viewer + CSRF | Yes (90 / min) |
| `cron/price-sync` GET | `CRON_SECRET` | N/A (secret) |
| `cron/renewals` GET | `CRON_SECRET` | N/A (secret) |
| `cron/worker` GET | `CRON_SECRET` | N/A (secret) |
| `game-services/[...path]` | auth + assignment/staff role + CSRF + Zod | Yes |
| `health` GET | public probe | No (read only) |
| `metrics` GET | auth + `can` or `CRON_SECRET` | No |
| `notifications` GET/POST/DELETE | auth + CSRF (write) | Yes |
| `orders` GET/POST | auth + CSRF (POST) | Yes (15 / min on POST) |
| `orders/[id]/pay` POST | auth + CSRF | Yes (20 / min) |
| `orders/[id]/refund-request` POST | auth + CSRF | Yes |
| `orders/[id]/status` GET | auth + owner check | Yes (30 / min) |
| `products/[slug]/image` GET | public (active product image) | No (read only) |
| `reseller/apply` POST | auth + CSRF | Yes |
| `reseller/keys` POST/DELETE | auth + CSRF | Yes |
| `services/[id]/[action]` POST | auth + owner/staff + CSRF | Yes |
| `tickets` POST | auth + CSRF | Yes (8 / 15 min) |
| `tickets/[id]` GET/POST | auth + owner/staff + CSRF | Yes (write) |
| `tickets/[id]/attachments/[messageId]` GET | auth + owner/staff | No (read only) |
| `v1/reseller/*` | reseller API key + scope + DB-backed limit | Yes (per key) |
| `wallet` GET | auth | No (read only) |
| `wallet/topup` POST | auth + CSRF | Yes |
| `wallet/transactions` GET | auth | No (read only) |
| `wallet/transfer` POST | auth + CSRF | Yes |
| `wallet/withdraw` POST | auth + CSRF | Yes |
| `webhooks/famgateway` POST | HMAC signature | N/A |
| `webhooks/nowpayments` POST | HMAC signature | N/A |

Gaps found and fixed in Step 3:
- `admin/[...path]` GET had no rate limit. Added 120/min per admin.
- Login limit was keyed by IP+email only. Split into per-IP and per-account buckets (10 / 15 min each).
- OTP resend limit was per IP only. Added per-account bucket (10 / 15 min).
- No public search API route exists; admin search is a server-rendered form submit (one request per submit).

## 1.6 Module-level in-memory state

| File | State | Used for | Correctness depends on it? |
| --- | --- | --- | --- |
| `src/lib/redis.ts` | `swappyMemoryCache`, `swappyInflightCache`, `swappyVersionCache`, `memoryBuckets` | Cache fallback, in-process rate-limit fallback | Partly for rate limiting when Upstash is absent |
| `src/lib/resilience.ts` | `swappyBreakers` Map | Circuit breaker state | No (per-instance fail-fast only) |
| `src/lib/metrics.ts` | `swappyMetrics` samples | Latency dashboard samples | No (bounded, informational) |
| `src/lib/currency.ts` | `rcRatesCache` | 60s FX rate cache | No (DB is source of truth) |
| `src/lib/prisma.ts` | `globalForPrisma.prisma` | Reuse one Prisma client | No (connection pool only) |

Money, orders, sessions, notifications, idempotency keys and OTPs are all stored in Postgres. Upstash Redis is used when `UPSTASH_REDIS_REST_URL` and `UPSTASH_REDIS_REST_TOKEN` are set.

## 1.7 Upload handlers

**Upload feature exists.** Handlers found:
- `src/app/api/account/avatar/route.ts` — profile picture (signed-in user, 2 MB cap, magic-byte check).
- `src/app/api/admin/products/[id]/image/route.ts` — product image (staff with `products.manage`, 2 MB cap, magic-byte check).
- `src/app/api/tickets/route.ts` + `src/lib/ticket-files.ts` — ticket attachment (signed-in user, base64, 2 MB cap, declared MIME allowlist only).
- `src/components/soulixer/files-tab.tsx` — uploads files to a short-lived provider signed URL; no server-side file storage in this app.

Step 6 applies. Findings:
- Avatar and product image already check magic bytes (JPEG/PNG/WebP), reject SVG and store bytes in Postgres (not `public/`).
- Ticket attachments trusted the declared MIME type and stored the original filename. Fixed in Step 6: magic-byte verification, SVG rejected, random UUID filename, image re-encode when `sharp` is available.
- Served files use auth/owner checks (not a public folder). Product images are intentionally public. Avatar/ticket files are private; ticket storage still uses session auth rather than a time-limited signed URL.

## 1.8 Prisma queries inside loops (N+1 candidates)

| File | Line | Loop | Await inside loop | Verdict |
| --- | --- | --- | --- | --- |
| `src/lib/notifications.ts` | 49 | `for (const member of staff)` | `notify(...)` -> `findUnique` + `create` per staff member | **N+1 — fixed** to one `createMany` (before: 2 + 2N queries; after: 2 queries) |
| `src/lib/provisioning/index.ts` | 63 | `for (const service of services)` | `prisma.supplier.findUnique` (and fallback) per service | **N+1 — fixed** with one `supplier.findMany` prefetch (before: 1 + 2N; after: 2) |
| `src/lib/notifications.ts` | 49 | staff notify | included above | fixed |
| `src/lib/renewals-cron.ts` | 43, 78 | services loops | renewal find, compute, notifications, emails per service | Background cron; sequential by design per service; documented, not a page query. Partial. |
| `src/lib/provisioning/index.ts` | 63 | services loop | provisioning per service | Sequential provider calls are intentional; supplier lookup N+1 fixed. |
| `src/lib/payments/service.ts` | 309, 418, 436, 481, 506 | payment reconciliation loops | provider verify + upsert per payment | Provider calls must be per payment; not a page query. Documented. |
| `src/lib/orders.ts` | 648 | `for (const item of order.items)` | `tx.hostingService.create` per item | Transactional creates that need generated ids; not an N+1 read. Kept. |
| `src/lib/currency.ts` | 48, 107 | currency list | upsert per currency inside one transaction | Fixed 5-row currency set; not user data. Kept. |
| `src/lib/jobs.ts` | 108 | claimed jobs | per-job processing | Worker queue design. Kept. |

## 1.9 List pages without a limit or pagination

| Page | Before | Action |
| --- | --- | --- |
| `src/app/dashboard/tickets/page.tsx` | `findMany` with no `take`/`skip`, no pagination | Fixed to 25/page + `page` param (Zod) |
| `src/app/dashboard/invoices/page.tsx` | `take: 100`, no pagination | Fixed to 25/page + `page` param |
| `src/app/dashboard/transactions/page.tsx` | `take: 60` (hard cap), no pagination | Fixed to 25/page + `page` param for payments and wallet entries |
| `src/app/dashboard/services/page.tsx` | `findMany` no cap for services and assignments | Fixed to 25/page for both lists |
| `src/app/dashboard/orders/page.tsx` | 10/page, manual page parsing | Fixed to 25/page + Zod page validation |
| `src/app/admin/tickets/page.tsx` | `take: 80`, no pagination | Fixed to 25/page |
| `src/app/admin/notifications/page.tsx` | `take: 40`, no pagination | Fixed to 25/page |
| `src/app/admin/wallets/page.tsx` | `take: 100` + `take: 40`, no pagination | Fixed to 25/page for wallets; ledger keeps 25 latest |
| `src/app/admin/orders/page.tsx` | Already 25/page with Pagination | OK |
| `src/app/admin/customers/page.tsx` | Already 25/page with Pagination | OK |
| `src/app/admin/invoices/page.tsx` | Already paginated | OK |
| `src/app/admin/transactions/page.tsx` | Already paginated | OK |
| `src/app/admin/activity/page.tsx` | Already paginated | OK |
| `src/app/admin/api-logs/page.tsx` | Already paginated | OK |
| `src/app/admin/webhooks/page.tsx` | Already paginated | OK |
| `src/app/dashboard/notifications/page.tsx` | Already paginated | OK |
| Client admin lists (`refunds`, `affiliates`, `resellers`, `coupons`, `withdrawals`, `tickets` panel, etc.) | Loaded from `/api/admin/*` with server-side `take` caps but no page parameter | Partial — capped server-side, page parameter not added in this pass |

## Other audit notes

- Security headers already include CSP, X-Frame-Options, nosniff and Referrer-Policy. HSTS was missing (fixed in Step 3). CSP `connect-src` was `https:` wildcard (tightened in Step 3).
- Outbound calls to Resend, FamGateway, NOWPayments, Pterodactyl, Soulixer, Redis and the FX provider already use `AbortController` timeouts. Circuit breaker existed for email, payments and Pterodactyl; Soulixer had none (added in Step 4).
- `@vercel/otel` is already installed in `package.json` and wired in `src/instrumentation.ts`.
- `src/lib/logger.ts` and structured JSON logging already exist. 26 `console.error` calls in API routes were replaced in Step 4.
- `src/lib/cache.ts` did not exist. Cache lived in `src/lib/redis.ts` and fell back to in-memory cache even without Redis (fixed in Step 2).
