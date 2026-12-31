# SWAPPY Operations Guide

This guide covers the production setup that cannot be completed from code alone: email OTP delivery, Redis, monitoring, backups, worker deployment and rollback.

## 1. Email OTP — Resend (free tier)

**Provider chosen:** Resend (`https://resend.com`), because the codebase already used it and it has a clean HTTP API with a usable free tier.

Official free-plan limits verified December 2026 from Resend documentation/pricing:

| Limit | Free plan |
| --- | --- |
| Emails per month | 3,000 |
| Emails per day | 100 (UTC, hard cap) |
| API rate limit | 10 requests/second |
| Verified domains | 1 |

**Setup**

1. Create a Resend account and add your sending domain (keep `rainycart.host` unless you confirm a new domain).
2. Add the DNS records Resend shows (SPF + DKIM, and DMARC for best deliverability). Wait until the domain shows **Verified**.
3. Create an API key with **Sending access** only.
4. Set these values in Vercel → Project → Settings → Environment Variables (Production and Preview), or in Freebuff Settings → Project settings → Secrets for commands:
   - `EMAIL_PROVIDER=resend`
   - `EMAIL_API_KEY=re_...` (or legacy `RESEND_API_KEY`)
   - `EMAIL_FROM="Swappy Hosting <noreply@your-verified-domain>"` — must be on the verified domain.
   - Optional: `OTP_EXPIRY_SECONDS=300`, `OTP_RESEND_COOLDOWN=60`, `OTP_MAX_ATTEMPTS=5`, `OTP_PEPPER=<random secret>`.
5. Redeploy, sign up with a real mailbox and confirm the code arrives. One-time codes are never returned to the browser, in API responses or in page HTML; **no environment fakes delivery**.

**Flow:** when `SIGNUP_EMAIL_VERIFICATION_ENABLED` is on, register stores a `PENDING` user + hashed OTP (no session) and `verify-otp` consumes the code once, marks the email verified and starts the session. When it is `false`, register creates an `ACTIVE` account with `emailVerifiedAt = null` and sends no code. Sign-in is password only: the server verifies the password (Argon2id; legacy bcrypt is rehashed on successful login) and creates the HTTP-only session directly, with optional TOTP when 2FA is enabled. No email OTP is sent or required at login. OTPs (signup and email-change verification) are 6 digits, 5-minute expiry, 60-second resend cooldown, 5 attempts, HMAC-SHA256 hashed with a pepper, single use and row-locked during verification.

If a provider or deliverability problem appears, check `GET /api/health` → `email.configured` and the structured `email.*` log events (secrets and codes are never logged).

## 2. Redis cache and distributed rate limiting — Upstash REST (optional)

**Provider:** Upstash Redis via REST (no TCP, works on Vercel serverless).

Official free-plan limits verified December 2026:

| Limit | Free plan |
| --- | --- |
| Commands per month | 500,000 |
| Storage | 250 MB |
| Bandwidth | 10 GB/month |
| Databases | 1 |
| Throughput | 10,000 commands/second |

**Setup**

1. Create an Upstash Redis database in the region closest to your Vercel functions.
2. Copy the REST URL and REST token.
3. Set `UPSTASH_REDIS_REST_URL` and `UPSTASH_REDIS_REST_TOKEN` (or `KV_REST_API_URL` / `KV_REST_API_TOKEN`).
4. Redeploy and check `GET /api/health` → `redis.configured` and `redis.reachable`.

**Behaviour when absent or down:** all cache reads fall back to a bounded in-process cache; rate limiting falls back to in-process fixed windows; after 30 seconds of errors the Redis circuit skips Redis calls. Redis is **never** the source of truth for money, orders, sessions or OTPs. Cache namespaces are versioned (`catalog`, `settings`) and invalidated on product/settings mutations. Keys use TTL + local in-flight dedupe + a short Redis lock for stampede protection.

**Cached data:** product catalog, product detail by slug, storefront summary, testimonials (settings), reseller product pricing. Cache values contain no per-user secrets.

## 3. Monitoring and alerts

- `GET /api/health` — liveness/readiness probe. Returns DB reachability + latency, Redis state, open circuit breakers, email provider configuration and status (`healthy` / `degraded` / `unhealthy`). Returns `503` only when the database is unreachable.
- `GET /api/metrics` — requires `Authorization: Bearer $CRON_SECRET` or an admin session. Returns P50/P95/P99 and error rate for recorded API/provider/worker calls, 24-hour API log summary, DB latency, cache hit ratio and Redis health, breaker snapshots, job counts (including failed jobs and pending OTP/transactional email jobs), memory/uptime and email config. Secrets are never returned.
- OpenTelemetry: `src/instrumentation.ts` registers `@vercel/otel` (`service.name=swappy`). Set `OTEL_EXPORTER_OTLP_ENDPOINT`/`OTEL_EXPORTER_OTLP_HEADERS` to export traces to a collector or an OTLP-compatible free tier.
- Structured logs: JSON lines with timestamp, level, event, request id, method, path, status, duration and redacted fields. Sensitive keys (password, token, otp, secret, api key, cookie, authorization) are replaced with `[redacted]`.

Suggested free monitoring: Vercel's built-in function logs + a external uptime monitor (for example Better Stack or UptimeRobot free tier) polling `/api/health` every 1–5 minutes and alerting on non-200 or `status != healthy`. Alert on `/api/metrics` job `failed > 0`, open circuits, elevated P95, and `email.configured=false`.

## 4. Backups and restore

Automated provider backups are preferable to application dumps:

- **Neon:** enable point-in-time restore/branching on the project (check current plan limits in the Neon console). Use the pooled connection string in `DATABASE_URL` for serverless.
- **Vercel Postgres / other managed Postgres:** enable the provider's automated backups/PITR and confirm retention.

For a self-managed or local Postgres:

```bash
# Requires PostgreSQL client tools (pg_dump / pg_restore) on PATH or PG_DUMP_BIN set.
DATABASE_URL="postgresql://..." BACKUP_DIR=./backups BACKUP_RETENTION_DAYS=14 node scripts/backup-db.mjs
```

The script fails loudly and deletes partial files if `pg_dump` is unavailable or the output is suspiciously small. It does not print the database URL.

**Restore test procedure (never restore over production directly):**

```bash
createdb swappy_restore_test
pg_restore --clean --if-exists --no-owner --no-privileges \
  --dbname "postgresql://user:pass@host:5432/swappy_restore_test" backups/swappy-YYYYMMDDTHHMMSSZ.dump
# Point a staging app at swappy_restore_test and verify login, catalog, orders and wallet ledger reconciliation.
```

**Status:** the backup script is implemented and fails safely when `pg_dump` is missing. `pg_dump` was **not installed** in this environment, so no real dump or restore test has been run here. Complete a restore test before claiming backups work in production.

Migrations are additive (`prisma/migrations/0003_otp_and_indexes` adds `EmailOtp` and indexes). Never roll back a migration destructively. On an existing database created with `prisma db push`, apply additive SQL or re-baseline `_prisma_migrations` before switching to `prisma migrate deploy`; take a backup first. New/fresh databases can run `prisma migrate deploy` directly.

## 5. Worker and cron deployment

The DB-backed queue (`BackgroundJob`) handles provisioning, email jobs, renewal cycles, reconciliation, panel sync, webhook retries and cleanup.

- Vercel Hobby/Pro cron jobs are time-limited and must not run long workers. Configure Vercel Cron to call `GET/POST /api/cron/worker` and `/api/cron/renewals` with `Authorization: Bearer $CRON_SECRET` (the project's existing cron config).
- For continuous processing, run `npm run worker` as a separate long-lived service on a host that supports background processes (for example Railway/Render/Fly worker or a VPS). It needs the same env vars (at minimum `DATABASE_URL`, `ENCRYPTION_KEY`, `CRON_SECRET`, email/Redis vars). Do not run it inside an ordinary serverless function.
- For email jobs, `SEND_EMAIL` jobs are processed by the worker; OTP emails are sent directly and time-critically.

## 6. Deployment, health and rollback (Vercel)

- **Health criteria:** `/api/health` returns `200` with `database: reachable`, and the key pages (`/`, `/products`, `/login`) return `200`.
- **Rollback:** use Vercel → Deployments → select the previous healthy deployment → **Promote to Production** (or Instant Rollback). Because all schema changes are additive, the previous code remains compatible with the new schema. Do **not** roll back or drop columns/tables destructively.
- **Deployment protection:** keep `CRON_SECRET` set, keep `/api/metrics` protected, and ensure environment variables are set for Production/Preview separately.
- **Do not run destructive DB resets** (`prisma migrate reset`, `db push --force-reset`) against production.

## 7. Known production limits and remaining credentials

- Resend free tier: 3,000/month and 100/day — signup verification and password reset emails count toward this.
- Upstash free tier: 500K commands/month; cache + rate limiting share the quota. If exceeded, caching falls back to memory and distributed limits weaken across instances.
- No live Resend or Upstash credentials were configured in this environment, so live delivery and distributed Redis behaviour are **not verified** here. Automated tests run with Redis absent and email unconfigured (mocked/none), and verify fallback and OTP logic.
- Production Vercel/Neon settings, DNS verification and secrets must be configured by the account owner. `@rainycart.host` addresses and DB identifiers were preserved because no new domain was confirmed.
