# RainyCart Hosting

Premium VPS, Windows RDP and Pterodactyl game server hosting platform — public storefront, customer dashboard, automated provisioning, FamGateway INR + NOWPayments crypto payments, multi-currency billing, admin control center, resellers and affiliates.

> Brand note: the brief heading says “Swappy Hosting”; the brand used across the product, logo, invoices and code is **RainyCart Hosting**, as specified in the brand identity section.

## Highlights

- **Public site**: hero, animated infrastructure art, product categories, featured plans, global locations, honest catalog statistics, FAQ, testimonials (only from Admin → Settings; empty state otherwise), legal pages, reseller landing and API docs.
- **Multi-currency**: USD, EUR, INR, PKR, BDT. Base prices are stored in USD; display prices use effective rates (provider rate + admin margin, or manual overrides). Every order/invoice stores the currency and rate used and never changes currency silently.
- **Checkout**: configurator (plan, CPU/RAM/storage, location, OS/game, billing cycle, add-ons, coupon), instant totals, explicit settlement disclosure, wallet / FamGateway UPI / NOWPayments crypto. Payment is verified server-side only.
- **Customer dashboard**: overview, services, service control room (real Pterodactyl metrics, power controls, live console, backups, startup variables, read-only file listing, encrypted credential reveal), invoices (print/PDF), transactions, wallet top-up, renewals, tickets, affiliates, API access, profile, security (2FA, password, sessions), settings (theme + currency), notifications.
- **Pterodactyl**: multi-panel connection, encrypted Application + optional Client API keys, test/sync (locations, nodes, allocations, nests, eggs), idempotent provisioning (`external_id = service.id`), suspend/unsuspend/reinstall/terminate, live metrics/console/backups/startup/files via Client API. Orders for game products are blocked until the product is mapped to a panel, location, nest and egg.
- **Payments**: FamGateway (`/create-order.php`, `/verify-order.php`, signature-verified webhook) for INR UPI; NOWPayments hosted invoices with HMAC-SHA512 IPN verification for crypto (finished settles, underpaid marked UNDERPAID); USD wallet. Idempotent settlement with row locks.
- **Admin console**: overview analytics, customers, orders (retry provisioning, manual service activation, cancel, wallet refund), products (configurations, add-ons, supplier cost, Pterodactyl mapping), VPS/RDP plans, game plans, suppliers, Pterodactyl panels, gateways, crypto, currency rates, transactions, invoices, coupons, affiliates, resellers (approval, terms, wallet), tickets, notifications, API logs, webhooks, audit logs, reports, settings.
- **Resellers**: application + approval, reseller dashboard with API keys and wholesale catalogue, REST API (`/api/v1/reseller/*`) with `X-API-Key`, DB-backed per-minute rate limits, monthly order limits, wallet debit, idempotency and docs with examples.
- **Security**: bcrypt passwords, HTTP-only session cookies, CSRF origin checks for cookie mutations, RBAC roles/permissions, input validation with Zod, rate limits, AES-256-GCM encryption for secrets/credentials, webhook signature verification, audit logs, CSP and security headers, ownership checks on every customer/admin query.
- **UX**: dark + light themes persisted with OS default, mobile drawer/bottom nav, Recharts graphs, Anime.js v4 motion with `prefers-reduced-motion` support, accessible controls and skip link.

## Tech stack

Next.js 15 (App Router) · React 19 · TypeScript · Tailwind CSS · shadcn-style components · Lucide icons · Anime.js v4 · Recharts · Prisma ORM · PostgreSQL · Zod · bcryptjs. Background jobs use a PostgreSQL queue (`BackgroundJob`, `FOR UPDATE SKIP LOCKED`) processed by an inline `after()` hook, a worker script, and/or a protected cron route. Redis is optional and not required.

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
| Super Admin | `admin@rainycart.host` | `SEED_ADMIN_PASSWORD` (`RainyCart!2026` in `.env.example`) |
| Reseller (approved, Nova Hosting, 15% wholesale) | `reseller@rainycart.host` | `RainyCart!2026` |
| Customer | `demo@rainycart.host` | `SEED_DEMO_PASSWORD` (`RainyCart!2026`) |

The demo customer has an active affiliate code `AARAV10` (10%). No fake orders, services, revenue or testimonials are seeded. `WELCOME10` (10% off, min $5, max 250 uses) is seeded as a real coupon.

In development, when `RESEND_API_KEY` is empty, verification/reset links are logged and returned as `dev*Url` fields to speed up local testing. In production configure Resend (or replace `src/lib/email.ts` with your provider); links are never returned when `NODE_ENV=production`.

## Environment variables

| Variable | Required | Purpose |
| --- | --- | --- |
| `DATABASE_URL` | yes | PostgreSQL connection string (`?schema=public`). |
| `APP_URL` | yes | Public base URL without trailing slash. Used in payment callbacks, emails, referral links, reseller docs. |
| `ENCRYPTION_KEY` | yes | 64 hex chars or base64 32-byte key. Encrypts supplier keys, Pterodactyl keys, payment keys, 2FA secrets and server credentials. Changing it makes stored secrets unreadable. |
| `CRON_SECRET` | yes (prod) | Bearer secret for `/api/cron/renewals` and `/api/cron/worker`. |
| `RESEND_API_KEY`, `EMAIL_FROM` | optional | Transactional email. Without it, non-dev email sends are skipped and logged. |
| `REDIS_URL` | optional | Reserved for external job runners; not required. |
| `WORKER_INTERVAL_MS` | optional | Worker poll interval (default 5000 ms). |
| `SEED_ADMIN_*`, `SEED_DEMO_*` | seed only | Bootstrap credentials used by `prisma/seed.ts`. |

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

### Wallet

- Balances are in USD. Wallet payments settle inside the same DB transaction as the order (row locks), so insufficient balance fails without creating a service.
- Wallet top-ups use orders with product slug `wallet-topup`; they credit the wallet only after verified payment.

### Refunds

- Admin → Order → **Refund to wallet** credits the order's USD base total to the customer wallet, marks the order/invoice/payment REFUNDED, cancels services and terminates mapped Pterodactyl servers. Gateway-side refunds are not automated because no provider refund endpoints were verified. Wallet top-up cash refunds are handled manually by billing.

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
- `GET /products`, `GET /orders`, `GET /orders/{id}`, `POST /orders`.
- Orders are created in USD at `1 − wholesaleDiscountPercent` of retail (then billing-cycle discounts), paid instantly from the reseller wallet in a locked transaction, and queued for provisioning. Idempotency keys prevent double charging; insufficient balance cancels/voids the order with HTTP 402.
- Rate limits are enforced per minute via `ResellerApiUsage` rows and the reseller's `rateLimitPerMinute`; monthly order limits use `monthlyOrderLimit`. API usage is logged in API Logs. Master supplier/panel credentials are never exposed.

## Background jobs, worker and cron

- Queue table: `BackgroundJob`. Producer: payment settlement / reseller orders enqueue `PROVISION_ORDER`. Claiming uses `FOR UPDATE SKIP LOCKED`; retries back off and mark `FAILED` after `maxAttempts`.
- Consumers: inline `after()` on payment routes, `npm run worker`, and `GET/POST /api/cron/worker` with `Authorization: Bearer $CRON_SECRET`.
- Renewals: `GET/POST /api/cron/renewals` sends one reminder per due date inside 3 days, marks overdue services EXPIRED and suspends mapped Pterodactyl servers, and notifies customers/staff. It never auto-charges a wallet. Schedule it e.g. hourly or daily with an external scheduler.
- `/api/health` returns database reachability for container health checks.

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

## Verification status and known limits

- TypeScript typecheck and `next build` are run in this workspace.
- Live FamGateway/NOWPayments payments require real provider keys and webhook secrets; without them those methods stay disabled with clear configuration errors. No payment or provisioning success is simulated.
- Live Pterodactyl provisioning/console/metrics require a real panel URL with valid Application/Client API keys; the admin flow (test/sync) reports provider errors verbatim.
- Datalix API documentation was not supplied, so no Datalix endpoints were invented; VPS/RDP/dedicated orders use manual fulfilment.
- Server file access in the customer dashboard is a read-only directory listing; editing stays in the Pterodactyl panel.
- Transactional email without `RESEND_API_KEY` is logged only (in-app notifications and ticket replies still work).
- Legal pages are practical templates for a hosting business, not jurisdiction-specific legal advice.
