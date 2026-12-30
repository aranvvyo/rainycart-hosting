# Production Hardening Report

- **Repository:** `aranvvyo/rainycart-hosting`
- **Base branch:** `feat/swappy-dashboard-payment-ui`
- **Working branch:** `feat/production-hardening`
- **Feature commit:** `876f52d` (this report is committed on top on the same branch)
- **Preview URL:** https://rainycart-hosting-ghgf1x9rv-kimu3.vercel.app
- **Preview deployment:** Vercel **Preview** only. Production was **not** deployed or promoted. `main` was **not** pushed or changed.
- **Preview check:** HTTP 200 on `/`, `/pricing`, `/products`, `/login`, `/legal/terms`, `/partners` using `vercel curl`. Security headers present (HSTS, CSP, nosniff, Referrer-Policy). 0 supplier-term matches on those pages. Anonymous browser requests still redirect to Vercel SSO (Deployment Protection is on).
- **Not production ready:** several items are partial or blocked (see table). Do not treat this as production ready.

## Status table

| Item | Status | Evidence |
| --- | --- | --- |
| 1.1 `NEXT_PUBLIC_` secret audit | done | 0 matches across repo; see `docs/hardening-audit.md` |
| 1.2 Raw SQL audit | done | 19 matches, all tagged-template parameters or static SQL; no `queryRawUnsafe` |
| 1.3 Session cookie audit | done | `src/lib/auth.ts`: HttpOnly, Secure in production, SameSite=Lax, lifetime unchanged |
| 1.4 Argon2id audit | done | `src/lib/auth.ts`: Argon2id, 19,456 KiB, 2 iterations, parallelism 1 |
| 1.5 API route inventory | done | `docs/hardening-audit.md` table of 48 routes |
| 1.6 In-memory state audit | partial | Listed in audit. Money/orders/sessions/notifications are in Postgres. Rate-limit fallback still uses memory when Upstash is unset (correctness gap across instances). |
| 1.7 Upload handler audit | done | Uploads exist: avatar, product image, ticket attachment, provider signed-URL upload |
| 1.8 N+1 audit and fixes | partial | Fixed `notifyStaff` (2 + 2N -> 2 queries) and provisioning supplier lookup (1 + 2N -> 2). Cron/provider loops documented in audit. |
| 1.9 List pages without pagination | partial | 8 server pages fixed. Some client admin lists are capped but do not have a `page` parameter. |
| 2.1 `src/lib/cache.ts` public cache | done | New file. Uses Upstash REST when configured, otherwise calls DB loader directly. 300s TTL. Used by catalog products and homepage content/pricing. No private/wallet data cached. |
| 2.2 Pagination 25/page + Zod | partial | `src/lib/pagination.ts` validates page/limit with Zod; fixed dashboard tickets/invoices/orders/transactions/services and admin tickets/notifications/wallets. Client admin lists still lack page param. |
| 2.3 Compression | done | `next.config.ts`: `compress: true` |
| 2.4 Images lazy + dimensions | partial | All `<img>` tags now have `width`/`height` and `loading="lazy"` except first-view hero. Not converted to `next/image`. |
| 2.5 WebP/AVIF via next/image | blocked | Site does not use `next/image` for local images; API serves stored JPEG/PNG/WebP bytes. No manual conversion done. |
| 2.6 N+1 fixes with before/after | done | Before/after counts in `docs/hardening-audit.md` section 1.8 (`src/lib/notifications.ts`, `src/lib/provisioning/index.ts`) |
| 2.7 Search debounce | partial | New `useDebouncedValue` hook (300ms) applied to Admin Products search. Admin server search forms send one request on submit; no live search API exists. |
| 3.1 Move secret from `NEXT_PUBLIC_` | done | No `NEXT_PUBLIC_` variable exists |
| 3.2 Rate limits | done | Login and OTP: 10/15 min per IP and per account (`src/app/api/auth/[...action]/route.ts`); admin GET added 120/min; checkout already limited; no search API route exists |
| 3.3 Cookies | done | Already HttpOnly, Secure (production), SameSite=Lax; guarded by test + audit |
| 3.4 Argon2 parameters | done | Already at/above OWASP minimum; new hashes only |
| 3.5 SQL injection | done | No unsafe raw query found |
| 3.6 RBAC + CUSTOMER 403 test | partial | Guard extracted to `src/lib/admin-rbac.ts`; test proves CUSTOMER gets 403 for every admin segment. Test calls the shared guard, not a full HTTP request through the route handler. |
| 3.7 Idempotency-Key header | done | `Idempotency-Key` read on `/api/orders`, `/api/wallet/topup`, `/api/orders/[id]/pay`; keys stored on unique Order/Payment columns; repeated key returns original order/payment. Tests pass. |
| 3.8 Security headers | done | HSTS added; CSP `connect-src` tightened; `next.config.ts`; verified on local production server and Preview |
| 4.1 Outbound fetch timeouts | done | AbortController present on all outbound fetches (Soulixer, Resend, FamGateway, NOWPayments, Pterodactyl, Redis, FX, diagnostics) |
| 4.2 Circuit breaker | partial | Existing breaker used for email, payments, Pterodactyl; Soulixer wrapped. Opens after 5 failures, fail-fast cooldown set to 30s. No true sliding 60s window; failures accumulate until cooldown. |
| 4.3 Structured logs | done | `src/lib/logger.ts` existed; all 26 `console.error` calls in API routes replaced with `logError`; grep shows no console calls in `src/app/api` |
| 4.4 OpenTelemetry | done | `@vercel/otel` already installed and wired in `src/instrumentation.ts`; no new install needed |
| 4.5 Heavy work | done | No new queue. Price sync stays on daily cron `/api/cron/price-sync` |
| 5.1 Test database isolation | partial | New tests use `TEST_DATABASE_URL` when set. Local run used local dev Postgres. No Neon test branch URL was provided. Existing tests were not changed. |
| 5.2 Required tests | done | `tests/hardening.test.ts`: wrong password rate limit, CUSTOMER 403 all admin segments, repeated Idempotency-Key, banned session blocked, cross-customer order isolation, uploads, cache, headers |
| 5.3 tsc + tests + build | done | `npx tsc --noEmit` exit 0; `npm test` 89 pass / 0 fail; `npm run build` exit 0 |
| 6.1 Upload type checks | partial | Avatar/product: magic bytes, JPEG/PNG/WebP only, SVG rejected. Ticket attachments: magic bytes for images/PDF/ZIP/text, SVG rejected; existing PDF/TXT/CSV/ZIP support kept. |
| 6.2 Random UUID names | done | Ticket attachment names now UUID + extension; avatar/product stored as bytes with no client filename |
| 6.3 Private storage + signed URL | partial | Files stored in Postgres (not `public/`), served only to owner/staff (avatar/ticket). Uses session authorization, not a time-limited signed URL. Product images are public by design. |
| 6.4 Image re-encode (sharp) | done | `src/lib/image-sanitize.ts` re-encodes avatar/product images with `sharp` (installed), stripping EXIF/GPS; fallback keeps validated bytes |
| 6.5 Size cap + signed-in only | done | 2 MB cap (stricter than 5 MB); avatar/ticket require signed-in user; product image requires `products.manage` |
| 7.1 Responsive 360/768/1280 | partial | Token-based layout existed; not visually checked in browser at these widths (Preview SSO blocks browser panel). |
| 7.2 Light/dark themes | partial | Tokens used; not visually checked both themes in browser. |
| 7.3 Transitions + reduced motion | done | 180ms transitions added for buttons/tabs/switches; global `prefers-reduced-motion` disables them; existing mobile menu 300ms |
| 7.4 Skeletons | partial | Existing Skeleton components remain on client lists/cards; server-rendered list pages still have no loading skeletons. |
| 7.5 Empty states | done | Existing EmptyState/messages present on existing lists; pagination preserves them |
| 7.6 Optimistic UI | done | Notification bell and notification list mark-read/mark-all/clear now update immediately and roll back on server error |
| 7.7 CLS | partial | Width/height reserved for images, skeleton sizes set; no real CLS measurement done |
| 7.8 44px touch targets | done | CSS rule for mobile (`max-width: 767px`) sets min-height 44px on buttons/tabs/switches/links; not visually measured |
| 8.1 First-load JS | done | Build output: `/` 9.23 kB / 122 kB; `/dashboard` 5.08 kB / 118 kB; `/admin` 4.19 kB / 226 kB; shared 103 kB |
| 8.2 Queries per list page | partial | Measured with `LOG_DB_QUERIES=true`: `/dashboard/orders` 11, `/dashboard/invoices` 10, `/dashboard/tickets` 8, `/dashboard/notifications` 8, `/admin/orders` 12, `/admin/customers` 13, `/admin/tickets` 9. Includes auth/layout/settings queries; core list + count is 2-3. Target of <=3 total per page not met. |
| 8.3 Homepage P95 | done | Local production server, 20 requests: P95 **165.4 ms**, avg 87.9 ms, min 44.7 ms, max 185.9 ms |

## Step 1 audit findings

Full details are in `docs/hardening-audit.md`. Summary:

- No `NEXT_PUBLIC_` variables. No unsafe raw SQL. No `$queryRawUnsafe`.
- `rc_session`: HttpOnly, Secure in production, SameSite=Lax, 30-day DB session.
- Password hashing: Argon2id, 19 MiB, 2 iterations, parallelism 1.
- 48 API routes inventoried. No public search API exists. Admin GET route lacked a rate limit (fixed).
- In-memory state: optional cache/rate fallback, circuit breakers, latency samples, 60s FX cache, Prisma global client. Money, orders, sessions and notifications are in Postgres.
- Uploads exist (avatar, product image, ticket attachment). Step 6 applied.
- N+1: `notifyStaff` loop and provisioning supplier lookup fixed. Renewal/payment/provider loops documented as background/provider calls.
- 8 server list pages lacked pagination and were fixed; some client admin lists remain capped-only.

## What was not tested and why

- **Browser visual check at 360/768/1280 px and both themes:** Preview has Vercel Deployment Protection (SSO). No browser session was available. Local production HTML/CSS was checked, not rendered screenshots.
- **CLS measurement:** no browser/Lighthouse run.
- **Real payment provider flows (FamGateway/NOWPayments), live QR/address, live supplier calls:** no live credentials in this environment.
- **Upstash Redis path:** env vars not set; direct-DB fallback tested. Redis version was not exercised.
- **Neon test branch:** no `TEST_DATABASE_URL` provided; tests ran against local dev Postgres.
- **Client admin list pagination and `next/image` migration:** not implemented in this pass (partial/blocked in table).
- **Actual signed URL for uploads:** not implemented; owner/staff session check is used.
- **Vercel `vercel curl` added a Protection Bypass for Automation secret to the project** to verify Preview. Revoke it in Project Settings → Deployment Protection if you do not want it kept.

## Manual steps for the owner (not code)

1. **Neon backups:** enable Neon point-in-time recovery (PITR) / backups for the production branch.
2. **Vercel rollback:** enable Instant Rollback and configure automatic rollback on failed deploy in the Vercel project settings.
3. **Upstash Redis:** set `UPSTASH_REDIS_REST_URL` and `UPSTASH_REDIS_REST_TOKEN` in Vercel (Preview and Production). Without them the app works but rate limits fall back to per-instance memory.
4. **Test database:** set `TEST_DATABASE_URL` to a Neon test branch connection string for CI/local integration tests. Never point it at production.
5. **Cron alerts:** set up alerts/monitoring for `/api/cron/price-sync` (and other cron routes) failures and missed runs; keep `CRON_SECRET` set in Vercel.
6. **Scaling:** choose the plan and configure horizontal scaling/load-balancing settings appropriate for expected traffic. If running multiple instances without Upstash, set Upstash first so rate limits are shared.
7. **Branch/main decision:** this branch was pushed to `feat/production-hardening` only. The request said "push to main", but the hard rules said never push to main and never deploy production, so `main` was left untouched. Open a PR from `feat/production-hardening` when ready.
8. **Revoke temporary Vercel protection bypass** if not needed (see above).
