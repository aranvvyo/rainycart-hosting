# Swappy Hosting

Premium VPS, Windows RDP and Pterodactyl game server hosting platform — public storefront, customer dashboard, automated provisioning, FamGateway INR + NOWPayments crypto payments, multi-currency billing, admin control center, resellers and affiliates.

> Swappy Hosting is the brand used across the product, logo, invoices, emails and code.

## Highlights

- **Public site**: hero, animated infrastructure art, product categories, featured plans, global locations, honest catalog statistics, FAQ, testimonials (only from Admin → Settings; empty state otherwise), legal pages, reseller landing and API docs.
- **Multi-currency**: USD, EUR, INR, PKR, BDT. Base prices are stored in USD; display prices use effective rates (provider rate + admin margin, or manual overrides). Every order/invoice stores the currency and rate used and never changes currency silently.
- **Checkout**: configurator (plan, CPU/RAM/storage, location, OS/game, billing cycle, add-ons, coupon), instant totals, explicit settlement disclosure, wallet / FamGateway UPI / NOWPayments crypto. Payment is verified server-side only.
- **Customer dashboard**: overview, services, service control room (real Pterodactyl metrics, power controls, live console, backups, startup variables, read-only file listing, encrypted credential reveal), invoices (print/PDF), transactions, wallet top-up, renewals, tickets, affiliates, API access, profile, security (2FA, password, sessions), settings (theme + currency), notifications.
- **Pterodactyl**: multi-panel connection, encrypted Application + optional Client API keys, test/sync (locations, nodes, allocations, nests, eggs), idempotent provisioning (`external_id = service.id`), suspend/unsuspend/reinstall/terminate, live metrics/console/backups/startup/files via Client API. Orders for game products are blocked until the product is mapped to a panel, location, nest and egg.
- **Payments**: FamGateway (`/create-order.php`, `/verify-order.php`, signature-verified webhook) for INR UPI; NOWPayments hosted invoices with HMAC-SHA512 IPN verification for crypto (finished settles, underpaid marked UNDERPAID); USD wallet. Idempotent settlement with row locks.
- **Admin console**: overview analytics, customers, team & access (staff invitations, roles, suspend/reactivate, login history), orders (retry provisioning, manual service activation, cancel, wallet refund), refund requests (partial/full approval, rejection, wallet ledger credit), products (configurations, add-ons, supplier cost, reseller price, regional price overrides, Pterodactyl mapping), VPS/RDP plans, game plans, suppliers (priority, fallback, response metrics), Pterodactyl panels, gateways, crypto, currency rates, transactions, deposits & withdrawals, invoices, coupons, affiliates, resellers (approval, terms, wallet), tickets (replies, internal notes, validated attachments), notifications, service health, API logs, webhooks, audit logs, reports, settings.
- **Staff authentication**: dedicated `/admin/login`, `/staff/login`, `/admin/signup` and `/staff/signup` pages, with compatibility redirects from `/staff-login` and `/register`. Public admin registration is disabled. The initial Super Admin is provisioned from `ADMIN_EMAIL` and `ADMIN_INITIAL_PASSWORD` (fallback `ADMIN_PASSWORD`; minimum 8 characters) with `npm run admin:create` or the one-time `/admin/signup` form. Staff accounts are created only by a Super Admin through `/staff/signup` or Admin → Team & Access and the one-time invitation page `/staff-invite`. Staff sign in with email and password only (optional TOTP when enabled), and every success or failure is recorded in login history. Admin team management is restricted to Super Admins only.
- **Resellers**: application + approval, reseller dashboard with API keys and wholesale catalogue, REST API (`/api/v1/reseller/*`) with `X-API-Key`, DB-backed per-minute rate limits, monthly order limits, wallet debit, idempotency and docs with examples.
- **Security**: Argon2id passwords (legacy bcrypt verifies and rehashes on login), password-only customer and admin sign-in, email OTP for signup when `SIGNUP_EMAIL_VERIFICATION_ENABLED` is on, temporary account lockout after repeated failures, HTTP-only session cookies, CSRF origin checks for cookie mutations, RBAC roles/permissions, input validation with Zod, distributed rate limits (Redis or memory fallback), AES-256-GCM encryption for secrets/credentials, SSRF protection for panel/supplier URLs, webhook signature verification, audit logs, CSP and security headers, ownership checks on every customer/admin query.
- **UX**: dark + light themes persisted with OS default, mobile drawer/bottom nav, Recharts graphs, Anime.js v4 motion with `prefers-reduced-motion` support, accessible controls and skip link.

## Tech stack

Next.js 15 (App Router) · React 19 · TypeScript · Tailwind CSS · shadcn-style components · Lucide icons · Anime.js v4 · Recharts · Prisma ORM · PostgreSQL · Zod · Argon2id (`@node-rs/argon2`) · `@vercel/otel`. Background jobs use a PostgreSQL queue (`BackgroundJob`, `FOR UPDATE SKIP LOCKED`) processed by an inline `after()` hook, a worker script, and/or a protected cron route. Optional Upstash Redis REST caching + rate limiting falls back to memory.

## Quick start (local)

Requirements: Node.js 20.12+ (Node 24 tested) and PostgreSQL 14+. No system PostgreSQL? `embedded-postgres` is included as a dev dependency and `npm run db:dev` starts a local server on port 5433 with data in `.pgdata`.

```bash
npm install
cp .env.example .env
# Set DATABASE_URL, ENCRYPTION_KEY (openssl rand -hex 32), CRON_SECRET (openssl rand -hex 24)
# Local embedded DB (optional): DATABASE_URL="postgresql://rainycart:rainycart@127.0.0.1:5433/rainycart?schema=public"
npm run db:dev            # only when using the embedded local database (keep it running)
npm run db:migrate        # applies prisma/migrations on a fresh database
# For an existing pushed dev database use: npm run db:push
npm run db:seed           # roles, admin, demo customer, catalog, coupon, exchange rates
npm run dev               # http://localhost:3000
npm run worker            # optional second terminal: background provisioning worker
```

### Seed accounts (change passwords in production)

| Role | Email | Password (from `.env`) |
| --- | --- | --- |
| Super Admin | `admin@rainycart.host` | `SEED_ADMIN_PASSWORD` (`Swappy!2026` in `.env.example`) |
| Reseller (approved, Nova Hosting, 15% wholesale) | `reseller@rainycart.host` | `Swappy!2026` |
| Customer | `demo@rainycart.host` | `SEED_DEMO_PASSWORD` (`Swappy!2026`) |

The demo customer has an active affiliate code `AARAV10` (10%). No fake orders, services, revenue or testimonials are seeded. `WELCOME10` (10% off, min $5, max 250 uses) is seeded as a real coupon.

Signup verification (when enabled) and email-change verification use real email OTPs through Resend. Sign-in uses email and password only. Set `EMAIL_PROVIDER=resend`, `EMAIL_API_KEY`, `EMAIL_FROM` and verify your sending domain. OTP codes are never returned to the browser, in API responses or in page HTML, in any environment. Without a configured provider the code is stored but delivery fails, and the code is invalidated. See `docs/OPERATIONS.md` for setup, free-tier limits, backups, monitoring and rollback.

## Environment variables

| Variable | Required | Purpose |
| --- | --- | --- |
| `DATABASE_URL` | yes | PostgreSQL connection string (`?schema=public`). |
| `APP_URL` | yes | Public base URL without trailing slash. Used in payment callbacks, emails, referral links, reseller docs. |
| `ENCRYPTION_KEY` | yes | 64 hex chars or base64 32-byte key. Encrypts supplier keys, Pterodactyl keys, payment keys, 2FA secrets and server credentials. Changing it makes stored secrets unreadable. |
| `CRON_SECRET` | yes (prod) | Bearer secret for `/api/cron/renewals` and `/api/cron/worker`. |
| `EMAIL_PROVIDER`, `EMAIL_API_KEY`, `EMAIL_FROM` | prod: yes | Resend transactional email, signup/email-change OTP and password reset links. Legacy `RESEND_API_KEY` also accepted. |
| `OTP_EXPIRY_SECONDS`, `OTP_RESEND_COOLDOWN`, `OTP_MAX_ATTEMPTS`, `OTP_PEPPER` | optional | OTP policy. Defaults: 300s, 60s, 5 attempts, pepper falls back to `ENCRYPTION_KEY`. |
| `UPSTASH_REDIS_REST_URL`, `UPSTASH_REDIS_REST_TOKEN` | optional | Upstash Redis REST cache + distributed rate limits; memory fallback if absent. |
| `ALLOW_PRIVATE_PANEL_HOSTS` | optional | Set `true` only for a trusted private-network panel/supplier URL. |
| `OTEL_ENABLED`, `OTEL_SERVICE_NAME`, `OTEL_EXPORTER_OTLP_*` | optional | OpenTelemetry tracing via `@vercel/otel`. |
| `REDIS_URL` | optional | Reserved for external job runners; not required. |
| `WORKER_INTERVAL_MS` | optional | Worker poll interval (default 5000 ms). |
| `ADMIN_EMAIL`, `ADMIN_INITIAL_PASSWORD` (fallback `ADMIN_PASSWORD`) | provisioning only | Initial Super Admin account for `npm run admin:create` and the one-time `/admin/signup` form. Password minimum is 8 characters. Existing passwords are never overwritten. |
| `SEED_ADMIN_*`, `SEED_DEMO_*` | seed only | Development demo credentials used by `prisma/seed.ts`. |

## First-run admin checklist

1. Sign in as Super Admin and open **Admin** (`/admin`).
2. **Currency Rates**: confirm rates synced (INR is commonly used by the default customer); adjust margin or add manual overrides. Base prices stay in USD.
3. **Products**: review seeded products. Add or edit resource configurations; every product needs at least one. For game products set the Pterodactyl panel, location, nest and egg (mapping is required before ordering opens).
4. **Payment Gateways / Cryptocurrency**: paste FamGateway API key and enable; paste NOWPayments API key + IPN secret and enable. Keys are encrypted and never returned to the browser.
5. **Pterodactyl Panels**: add panel URL + Application API key (and optional Client API key for customer console/metrics). Run **Test connection**, then **Sync**.
6. **Suppliers**: seeded Datalix supplier is disabled/manual. No Datalix API endpoints were supplied or verified, so VPS/RDP/dedicated products use **manual fulfilment**: after a paid order, open Admin → Orders → order, enter the real server IP/credentials in “Manual activation”, and the customer is notified and the order becomes ACTIVE.
7. **Settings**: store name, support email, tax %, checkout notice, invoice footer and optional real testimonials.
8. **Resellers / Affiliates**: approve pending applications and set terms.

## Payments

### FamGateway (INR UPI)

- Base URL `https://famgateway.in/api`, header `X-Api-Key`.
- Create order: `POST /create-order.php`; verification: `GET /verify-order.php?order_id=...`; status: `GET /checkout-status.php`.
- Webhook: `${APP_URL}/api/webhooks/famgateway`. Signature header `X-FamGateway-Signature` is verified as HMAC-SHA256 of the raw body using the API key. The handler then calls `/verify-order.php` before settling.
- Settlement: FamGateway always settles **INR**. For non-INR orders, the INR amount is computed from the order's USD base total at the current effective INR rate and stored on the payment. The order/invoice keep the customer's selected currency.
- Pending UPI sessions are reconciled on order status polling (`/api/orders/[id]/status`) so an order can complete even if the webhook is delayed.

### NOWPayments (crypto)

- `POST https://api.nowpayments.io/v1/invoice` with `x-api-key`, `ipn_callback_url`, `order_id`.
- Webhook: `${APP_URL}/api/webhooks/nowpayments`; `x-nowpayments-sig` verified as HMAC-SHA512 over deeply key-sorted compact JSON. `finished` settles; `partially_paid` marks the payment UNDERPAID (not activated); duplicate events are de-duplicated in `Webhook`.
- Settlement: USD. Wallet top-ups and non-USD orders settle at the USD value fixed at invoice creation.

### Wallet (double-entry ledger)

- Balances are stored in USD minor units (`Wallet.balanceMinor`, integer cents) and mirrored to `balanceUsd` for existing UI queries. All arithmetic uses BigInt minor units; floating point is never used for balances.
- Every movement posts a balanced `LedgerTransaction` with DEBIT and CREDIT `LedgerEntry` rows (customer wallet vs clearing/revenue/refund/adjustment/withdrawal account) and a `WalletTransaction` with a unique `txRef`. Duplicate credits/debits are rejected by the unique reference and row locks (`FOR UPDATE`). Negative balances are blocked.
- APIs: `GET /api/wallet`, `GET /api/wallet/transactions`, `POST /api/wallet/topup`, `POST /api/wallet/withdraw` (admin-enabled), `POST /api/wallet/transfer` (admin-enabled). Admin adjustments require a reason and are audited.
- Top-ups credit the ledger only after verified payment. Wallet payments debit and settle inside the same DB transaction as the order. Withdrawals debit (hold) funds immediately; rejection refunds them. Transfers lock both wallets in deterministic order.
- `reconcileWallet()` / `GET /api/wallet` verify the ledger sum equals the stored balance. Admin `GET /api/admin/wallets/{userId}` shows transactions and ledger entries.

### Refunds

- Admin → Order → **Refund to wallet** credits the order's USD base total to the customer wallet through the ledger, marks the order/invoice/payment REFUNDED, cancels services and terminates mapped Pterodactyl servers. Gateway-side refunds are not automated because no provider refund endpoints were verified; wallet top-up cash refunds are handled manually by billing.
- Payment providers live behind a registry (`src/lib/payments/providers.ts`) so new gateways can be added without changing checkout. Provider keys are configured in Admin and stored encrypted.

## Pterodactyl

- Application API (`Bearer <application key>`): `/api/application/servers`, `/servers/external/{external_id}`, `/users`, `/locations`, `/nodes`, `/nodes/{id}/allocations`, `/nests?include=eggs`, `/eggs`, suspend/unsuspend/reinstall/delete.
- Client API (`Bearer <client key>`): `/api/client/servers/{identifier}/resources|power|command|websocket|activity|backups|files/list|startup|startup/variable`. Customer console tokens are fetched server-side after an ownership check and never cached.
- Provisioning only runs for paid orders (verified payment or admin wallet refund is excluded). Each service stores `externalId = service.id` and a `PterodactylServerMapping`, making retries idempotent. Failures mark the order `PROVISIONING_FAILED`, notify staff, and can be retried from Admin → Order.
- If the optional Client API key is missing, customer power/console/metrics/backups/startup/files stay disabled with a clear notice. No fake live data is generated.

## VPS / RDP supplier framework

`Supplier` stores name, driver (`MANUAL`, `DATALIX`, `CUSTOM`), encrypted credentials, base URL, active/auto-provision flags, last test status and notes. Products map to a supplier with optional supplier cost (used for profit estimates). Only verified API drivers are implemented; unverified drivers are treated as manual, and the admin Test button explicitly reports that. Paid supplier/manual orders wait in `PROVISIONING` (“Awaiting manual setup”) until an administrator activates them with real delivered details.

## Reseller API

- Docs page: `/reseller/docs`.
- Base path: `/api/v1/reseller`; authentication `X-API-Key: rcr_live_...` (hash-only storage; shown once).
- `GET /products`, `GET /products/{slug}`, `GET /orders`, `GET /orders/{id}`, `POST /orders`.
- `GET /services`, `GET /services/{id}`, `POST /services/{id}/renew`, `POST /services/{id}/cancel`.
- `GET /usage` (wallet ledger, profit tracking, limits, customers), `GET /customers`.
- Keys carry scopes (`read`, `orders`, `services`). Keys are hashed; only the plaintext is shown once at creation. Admin can list/revoke keys (`GET /api/admin/reseller-keys`, `POST /api/admin/reseller-keys/{id}/revoke`).
- Orders are created in USD at `1 − wholesaleDiscountPercent` of retail (then billing-cycle discounts), paid instantly from the reseller wallet in a locked transaction with its own `ResellerTransaction` ledger (minor units, unique `txRef`), and queued for provisioning. Profit is stored on the order (`resellerRetailUsd`, `resellerProfitUsd`). Idempotency keys prevent double charging; insufficient balance cancels/voids the order with HTTP 402.
- Reseller service renewals debit the reseller wallet idempotently per request key and per service period; cancellation requests are ownership-checked.
- Rate limits are enforced per minute via `ResellerApiUsage` rows and the reseller's `rateLimitPerMinute`; monthly order limits use `monthlyOrderLimit`. Every request is logged with `resellerId`/`apiKeyId`. Master supplier/panel credentials are never exposed.

## Background jobs, worker and cron

- Queue table: `BackgroundJob`. Producer: payment settlement / reseller orders enqueue `PROVISION_ORDER`. Claiming uses `FOR UPDATE SKIP LOCKED`; retries back off and mark `FAILED` after `maxAttempts`.
- Consumers: inline `after()` on payment routes, `npm run worker`, and `GET/POST /api/cron/worker` with `Authorization: Bearer $CRON_SECRET`.
- Job types: `PROVISION_ORDER`, `SYNC_SERVICE`, `SYNC_ALL_SERVICES`, `RECONCILE_PAYMENTS`, `RETRY_WEBHOOKS`, `RENEWAL_CYCLE`, `SYNC_RESELLERS`, `CLEANUP`. Backoff is exponential (30s, 60s, 120s… max 1h); exhausted jobs are dead-lettered (`FAILED` + `deadLetterAt`) and staff are alerted. Stale `PROCESSING` locks are recovered after 10 minutes.
- Renewals: `GET/POST /api/cron/renewals` (and the `RENEWAL_CYCLE` job) sends one reminder per due date inside 3 days. On the due date it attempts an automatic wallet renewal (setting `autoRenewEnabled`, default on; idempotent per service due date), keeps unpaid services in a grace period (`graceDays`, default 3), then suspends/expires them and suspends mapped Pterodactyl servers. Successful renewal restores suspended Pterodactyl servers. Admin → Settings controls `autoRenewEnabled` and `graceDays`.
- Periodic jobs are scheduled idempotently by the worker/cron route (`reconcile` every 10 min, service sync and webhook retry every 15 min, reseller sync and renewal cycle hourly, cleanup daily). Failed jobs can be retried from the admin API.
- `/api/health` returns database reachability for container health checks.
- Backend API reference: [`docs/API.md`](docs/API.md).

## Docker deployment

```bash
cp .env.example .env    # set ENCRYPTION_KEY, CRON_SECRET, APP_URL
docker compose up -d --build
docker compose exec app npx prisma db seed   # optional: seed catalog, roles and demo accounts
```

`docker-compose.yml` runs PostgreSQL 16, the Next.js app (applies `prisma migrate deploy` on start) and a worker using the same image. Run `npx prisma db seed` only when you want the seeded catalog/admin; change the seed passwords immediately in production. Put a TLS-terminating reverse proxy (Caddy, Nginx, Traefik) in front of port 3000 so cookies are `Secure` and Pterodactyl WebSockets use `wss://`. Back up the `pgdata` volume regularly (`pg_dump`) and keep `ENCRYPTION_KEY` safe — without it encrypted secrets cannot be recovered.

Database changes: edit `prisma/schema.prisma`, run `npx prisma migrate dev --name <change>` locally and commit the generated migration; production applies it with `prisma migrate deploy`.

## Project structure

```
prisma/                 schema, seed, migrations
scripts/                dev-db.ts (embedded PostgreSQL), worker.ts
src/app/(public)/       home, products, pricing, checkout, reseller landing/docs, legal
src/app/(auth)/         login, register, forgot/reset password, verify email
src/app/dashboard/      customer dashboard pages
src/app/admin/          admin console pages (layout guard + RBAC per section)
src/app/reseller/       application landing, reseller dashboard, API docs
src/app/api/            auth, orders, checkout, payments webhooks, services, tickets, wallet, affiliate, reseller, admin, cron, health
src/components/         UI primitives, shells, charts, admin modules, client forms
src/lib/                prisma, auth, crypto, currency, pricing, orders, payments, provisioning, settings, jobs, renewals, reseller
```

## Backend completion notes (v2)

- Added Prisma migration `prisma/migrations/0002_backend_completion`: minor-unit wallet balances, double-entry `LedgerTransaction`/`LedgerEntry`, `WalletWithdrawal`, `ResellerTransaction`, API key scopes, reseller profit fields, job idempotency/dead-letter fields, hourly/daily cycles and product `supportedCycles`.
- New customer APIs: wallet summary/history/withdraw/transfer, `GET /api/orders`.
- New admin APIs: customers, orders, services, invoices, transactions, wallets/ledger, withdrawals, webhooks, audit/API logs, jobs, reseller keys, reports; job/webhook/payment retry/reconcile actions; withdrawal processing; ledger-based wallet adjustments.
- Automatic renewals and full worker job set are implemented. Datalix automation still requires official API documentation and credentials; no endpoints were invented.
- Checkout supports hourly/daily cycles when enabled on a product. Partial wallet + gateway split payments are not enabled because the configured gateways do not support a combined split settlement contract.
- Tests: `npm run test:backend` runs 12 integration tests against PostgreSQL with mocked provider APIs (FamGateway, NOWPayments, Pterodactyl). They are mock tests, not proof of live provider behaviour.

## How to apply the database migration

```bash
# Fresh database (applies 0001_init then 0002_backend_completion):
npx prisma migrate deploy
# Database previously created with `prisma db push` (no migration history):
# back up first, then either baseline + deploy or sync the schema:
npx prisma db push
# then seed/update roles/catalog if needed:
npm run db:seed
```

Migration `0002` is additive: it creates new tables/enums/columns and backfills `balanceMinor` from existing `balanceUsd`. It does not delete customer data.

## Verification status and known limits

- TypeScript typecheck, `next build`, `npm run test:backend` (12 tests) and HTTP smoke checks are run in this workspace.
- Live FamGateway/NOWPayments payments require real provider keys and webhook secrets; without them those methods stay disabled with clear configuration errors. No payment or provisioning success is simulated.
- Live Pterodactyl provisioning/console/metrics require a real panel URL with valid Application/Client API keys; the admin flow (test/sync) reports provider errors verbatim.
- Datalix API documentation was not supplied, so no Datalix endpoints were invented; VPS/RDP/dedicated orders use manual fulfilment.
- Server file access in the customer dashboard is a read-only directory listing; editing stays in the Pterodactyl panel.
- Transactional email without `EMAIL_API_KEY` is logged only (in-app notifications and ticket replies still work). In production, signup email verification (when enabled), email-change verification and password reset emails cannot complete without a working email provider. Password-only sign-in still works.
- Legal pages are practical templates for a hosting business, not jurisdiction-specific legal advice.
