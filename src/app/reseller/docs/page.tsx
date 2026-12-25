import Link from 'next/link';
import type { Metadata } from 'next';
import { AlertCircle, ArrowLeft, ArrowRight, Code2, KeyRound, ShieldCheck, Timer } from 'lucide-react';
import { ButtonLink } from '@/components/ui';

export const metadata: Metadata = { title: 'Reseller API Documentation', description: 'REST API documentation for the RainyCart Hosting reseller program.' };

function Code({ children, title }: { children: string; title?: string }) {
  return (
    <div className="overflow-hidden rounded-xl border border-line bg-[#090E0B]">
      {title && <div className="border-b border-white/10 px-4 py-2 font-mono text-[10px] font-bold uppercase tracking-wider text-white/45">{title}</div>}
      <pre className="overflow-x-auto p-4 font-mono text-[11.5px] leading-relaxed text-[#D6E0D8]"><code>{children}</code></pre>
    </div>
  );
}

function Endpoint({ method, path, description }: { method: string; path: string; description: string }) {
  return (
    <div className="flex flex-wrap items-center gap-2.5 rounded-xl border border-line bg-card px-4 py-3">
      <span className={`rounded-md px-2 py-1 font-mono text-[10px] font-extrabold ${method === 'GET' ? 'bg-info/15 text-info' : 'bg-brand text-brand-ink'}`}>{method}</span>
      <code className="font-mono text-xs font-bold text-ink">{path}</code>
      <span className="w-full text-[11px] text-muted sm:w-auto sm:flex-1 sm:text-right">{description}</span>
    </div>
  );
}

export default function ResellerDocsPage() {
  return (
    <div className="mx-auto max-w-5xl px-4 py-12 sm:px-6 lg:px-8 lg:py-16">
      <Link href="/reseller" className="mb-6 inline-flex items-center gap-1.5 text-sm font-semibold text-muted transition hover:text-ink"><ArrowLeft className="h-4 w-4" /> Reseller program</Link>
      <div className="eyebrow mb-3"><span className="eyebrow-dot" /> Developer docs</div>
      <h1 className="font-display text-3xl font-extrabold tracking-[-0.04em] text-ink sm:text-4xl">Reseller API reference</h1>
      <p className="mt-4 max-w-2xl text-sm leading-relaxed text-muted">Create and track hosting orders programmatically. The API is available to approved resellers with an active API key. Orders are paid from your reseller wallet at wholesale pricing and queued for provisioning immediately.</p>
      <div className="mt-6 flex flex-wrap gap-3"><ButtonLink href="/reseller/dashboard" size="md">Open dashboard <ArrowRight className="h-4 w-4" /></ButtonLink><ButtonLink href="/reseller" size="md" variant="secondary">Reseller program</ButtonLink></div>

      <section className="mt-10 space-y-4">
        <h2 className="flex items-center gap-2 font-display text-xl font-bold tracking-tight text-ink"><ShieldCheck className="h-5 w-5 text-brand" /> Authentication</h2>
        <p className="text-sm leading-relaxed text-muted">Send your reseller API key in the <code className="rounded bg-elevated px-1.5 py-0.5 font-mono text-xs text-ink">X-API-Key</code> header on every request. Keys start with <code className="rounded bg-elevated px-1.5 py-0.5 font-mono text-xs text-ink">rcr_live_</code> and are shown once when created. Only a SHA-256 hash is stored on our side. Never expose a key in browser code, mobile apps or public repositories.</p>
        <Code title="Base URL">{`https://your-rainycart-domain.example/api/v1/reseller`}</Code>
      </section>

      <section className="mt-10 space-y-4">
        <h2 className="flex items-center gap-2 font-display text-xl font-bold tracking-tight text-ink"><Code2 className="h-5 w-5 text-brand" /> Endpoints</h2>
        <div className="space-y-2.5">
          <Endpoint method="GET" path="/products" description="Available products with wholesale pricing" />
          <Endpoint method="GET" path="/orders" description="Your latest 50 reseller orders" />
          <Endpoint method="POST" path="/orders" description="Create and pay for a reseller order" />
          <Endpoint method="GET" path="/orders/{id}" description="Order, service and payment status" />
        </div>
        <p className="text-sm leading-relaxed text-muted">Every response is JSON: <code className="rounded bg-elevated px-1.5 py-0.5 font-mono text-xs text-ink">{'{"ok": true, "data": {...}}'}</code> on success, or <code className="rounded bg-elevated px-1.5 py-0.5 font-mono text-xs text-ink">{'{"ok": false, "error": "...", "code": "..."}'}</code> on failure.</p>
      </section>

      <section className="mt-10 space-y-4">
        <h2 className="font-display text-xl font-bold tracking-tight text-ink">List products</h2>
        <Code title="Request">{`curl -H "X-API-Key: rcr_live_..." \\
  https://your-domain.example/api/v1/reseller/products`}</Code>
        <Code title="200 response (excerpt)">{`{
  "ok": true,
  "data": {
    "reseller": {
      "companyName": "Nova Hosting",
      "wholesaleDiscountPercent": 15,
      "walletBalanceUsd": 100,
      "monthlyOrderLimit": 100,
      "rateLimitPerMinute": 60
    },
    "currency": "USD",
    "products": [
      {
        "slug": "linux-vps",
        "name": "Linux VPS",
        "category": "LINUX_VPS",
        "fulfillment": "MANUAL",
        "available": true,
        "locations": ["Mumbai, India", "Singapore"],
        "operatingSystems": ["Ubuntu 24.04 LTS", "Debian 12"],
        "configurations": [
          {
            "id": "clx...",
            "name": "Starter",
            "cpuCores": 1,
            "memoryMb": 1024,
            "diskMb": 20480,
            "bandwidthTb": 2,
            "retailMonthlyUsd": 6.99,
            "wholesaleMonthlyUsd": 5.94
          }
        ],
        "addons": []
      }
    ]
  }
}`}</Code>
        <p className="text-xs leading-relaxed text-muted">Quote <span className="font-semibold text-ink">wholesaleMonthlyUsd</span> is the undiscounted monthly wholesale cost. Longer billing cycles (QUARTERLY 5%, SEMIANNUAL 10%, ANNUAL 18% off retail, then your wholesale discount) are applied by the order endpoint and shown in the order response.</p>
      </section>

      <section className="mt-10 space-y-4">
        <h2 className="font-display text-xl font-bold tracking-tight text-ink">Create an order</h2>
        <Code title="Request body">{`{
  "productSlug": "minecraft-java",
  "configurationId": "clx...",
  "billingCycle": "MONTHLY",
  "location": "Mumbai, India",
  "operatingSystem": "Paper 1.21",
  "addonIds": ["clx..."],
  "customerEmail": "player@example.com",
  "customerName": "Aarav Sharma",
  "idempotencyKey": "order-2026-0001"
}`}</Code>
        <div className="overflow-x-auto rounded-xl border border-line bg-card">
          <table className="w-full min-w-[620px] text-left text-xs">
            <thead><tr className="border-b border-line bg-elevated/40 text-[10px] font-bold uppercase tracking-wider text-muted"><th className="px-4 py-3">Field</th><th className="px-4 py-3">Type</th><th className="px-4 py-3">Notes</th></tr></thead>
            <tbody className="divide-y divide-line">
              {[
                ['productSlug', 'string', 'Required. From GET /products.'],
                ['configurationId', 'string', 'Required when the product has configurations. Otherwise the default configuration is used.'],
                ['billingCycle', 'string', 'MONTHLY (default), QUARTERLY, SEMIANNUAL or ANNUAL.'],
                ['location', 'string', 'Optional. Must be one of the product locations when the product defines them.'],
                ['operatingSystem', 'string', 'Optional. OS or game/egg selection shown on the service.'],
                ['addonIds', 'string[]', 'Optional list of add-on IDs from GET /products.'],
                ['customerEmail / customerName', 'string', 'Optional. Stored on the order and service for your reference.'],
                ['idempotencyKey', 'string', 'Optional but strongly recommended. Repeat requests with the same key return the original order without charging again.'],
              ].map(([field, type, notes]) => <tr key={field}><td className="px-4 py-2.5 font-mono text-[11px] font-bold text-ink">{field}</td><td className="px-4 py-2.5 font-mono text-[10px] text-muted">{type}</td><td className="px-4 py-2.5 text-muted">{notes}</td></tr>)}
            </tbody>
          </table>
        </div>
        <Code title="Request">{`curl -X POST https://your-domain.example/api/v1/reseller/orders \\
  -H "X-API-Key: rcr_live_..." \\
  -H "Content-Type: application/json" \\
  -d '{
    "productSlug": "minecraft-java",
    "configurationId": "clx...",
    "billingCycle": "MONTHLY",
    "operatingSystem": "Paper 1.21",
    "customerEmail": "player@example.com",
    "idempotencyKey": "order-2026-0001"
  }'`}</Code>
        <Code title="201 response (excerpt)">{`{
  "ok": true,
  "data": {
    "alreadyProcessed": false,
    "wholesaleDiscountPercent": 15,
    "order": {
      "id": "clx...",
      "orderNumber": "RC-2612-AB12CD",
      "status": "PAID",
      "currency": "USD",
      "subtotalUsd": 5.12,
      "discountUsd": 0.9,
      "taxUsd": 0,
      "totalUsd": 5.12,
      "baseTotalUsd": 5.12,
      "customerEmail": "player@example.com",
      "items": [ { "productName": "Minecraft Java", "billingCycle": "MONTHLY", "priceUsd": 5.12 } ],
      "services": [ { "id": "clx...", "name": "Minecraft Java", "status": "PENDING", "pterodactylServer": false } ]
    }
  }
}`}</Code>
        <div className="flex items-start gap-2.5 rounded-2xl border border-line bg-card p-4 text-xs leading-relaxed text-muted shadow-soft"><AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-warning" /> The wallet debit, payment record and order settlement happen together. If your reseller wallet does not cover the order, the API returns <strong className="font-mono text-ink">402</strong> and the order is cancelled and voided — no service is created. When the response returns, the order is already <strong className="text-ink">PAID</strong>; provisioning runs in the background. Poll <span className="font-mono">GET /orders/&#123;id&#125;</span> until the service is <span className="font-mono">ACTIVE</span> (automated Pterodactyl products) or stays pending for our team (manual VPS/RDP products).</div>
      </section>

      <section className="mt-10 space-y-4">
        <h2 className="font-display text-xl font-bold tracking-tight text-ink">Order status values</h2>
        <div className="overflow-x-auto rounded-xl border border-line bg-card">
          <table className="w-full min-w-[520px] text-left text-xs">
            <thead><tr className="border-b border-line bg-elevated/40 text-[10px] font-bold uppercase tracking-wider text-muted"><th className="px-4 py-3">Order status</th><th className="px-4 py-3">Meaning for a reseller</th></tr></thead>
            <tbody className="divide-y divide-line">
              {[
                ['PAID', 'Payment received; provisioning has not started yet.'],
                ['PROVISIONING', 'Automated provisioning is running or the order needs manual setup by our team (check provisioningError / service status).'],
                ['ACTIVE', 'All services on the order are active.'],
                ['PROVISIONING_FAILED', 'Automated provisioning failed. Our team is notified and will retry or complete it.'],
                ['REFUNDED', 'Order was refunded to the reseller wallet and its services cancelled.'],
                ['CANCELLED', 'Unpaid order was cancelled or voided.'],
              ].map(([status, meaning]) => <tr key={status}><td className="px-4 py-2.5 font-mono text-[11px] font-bold text-ink">{status}</td><td className="px-4 py-2.5 text-muted">{meaning}</td></tr>)}
            </tbody>
          </table>
        </div>
      </section>

      <section className="mt-10 space-y-4">
        <h2 className="flex items-center gap-2 font-display text-xl font-bold tracking-tight text-ink"><Timer className="h-5 w-5 text-brand" /> Rate limits and errors</h2>
        <p className="text-sm leading-relaxed text-muted">Requests are limited per reseller account to the <span className="font-semibold text-ink">rateLimitPerMinute</span> shown in GET /products (default 60 per minute; configurable by an administrator). Each key has its own request counter and last-used timestamp in your dashboard. API calls are logged with method, path, status and duration; request bodies and keys are never logged.</p>
        <div className="overflow-x-auto rounded-xl border border-line bg-card">
          <table className="w-full min-w-[460px] text-left text-xs">
            <thead><tr className="border-b border-line bg-elevated/40 text-[10px] font-bold uppercase tracking-wider text-muted"><th className="px-4 py-3">HTTP</th><th className="px-4 py-3">Code</th><th className="px-4 py-3">When</th></tr></thead>
            <tbody className="divide-y divide-line">
              {[['401', 'unauthorized', 'Key missing, invalid or revoked.'], ['403', 'forbidden', 'Reseller account is not ACTIVE or the owner account is suspended.'], ['402', 'payment_required', 'Insufficient reseller wallet balance; order cancelled and voided.'], ['422', 'validation_error', 'Product, configuration, add-on, location or input is invalid.'], ['429', 'rate_limited', 'Per-minute API rate limit or monthly order limit reached.'], ['404', 'not_found', 'Order does not exist for this reseller.']].map(([http, code, when]) => <tr key={http}><td className="px-4 py-2.5 font-mono font-bold text-ink">{http}</td><td className="px-4 py-2.5 font-mono text-[11px] text-brand">{code}</td><td className="px-4 py-2.5 text-muted">{when}</td></tr>)}
            </tbody>
          </table>
        </div>
      </section>

      <section className="mt-10 space-y-4">
        <h2 className="flex items-center gap-2 font-display text-xl font-bold tracking-tight text-ink"><KeyRound className="h-5 w-5 text-brand" /> Node.js example</h2>
        <Code title="create-order.mjs">{`const BASE = process.env.RAINYCART_API_URL; // https://your-domain.example/api/v1/reseller
const KEY = process.env.RAINYCART_RESELLER_KEY;

async function api(path, options = {}) {
  const response = await fetch(BASE + path, {
    ...options,
    headers: { "X-API-Key": KEY, "Content-Type": "application/json", ...(options.headers || {}) },
  });
  const body = await response.json();
  if (!body.ok) throw new Error(\`\${response.status}: \${body.error}\`);
  return body.data;
}

const { products } = await api("/products");
const product = products.find((p) => p.slug === "minecraft-java" && p.available);
if (!product) throw new Error("Product not available");

const { order } = await api("/orders", {
  method: "POST",
  body: JSON.stringify({
    productSlug: product.slug,
    configurationId: product.configurations[0].id,
    billingCycle: "MONTHLY",
    operatingSystem: product.operatingSystems[0],
    customerEmail: "player@example.com",
    idempotencyKey: "order-2026-0001",
  }),
});
console.log("Order", order.orderNumber, order.status);

// Poll until provisioning finishes.
let current = order;
for (let attempt = 0; attempt < 30 && ["PAID", "PROVISIONING"].includes(current.status); attempt += 1) {
  await new Promise((resolve) => setTimeout(resolve, 5000));
  current = (await api(\`/orders/\${order.id}\`)).order;
}
console.log("Final status", current.status, current.services);
`}</Code>
      </section>

      <div className="mt-10 rounded-2xl border border-line bg-card p-5 text-xs leading-relaxed text-muted shadow-soft"><strong className="text-ink">Fair use:</strong> Reseller accounts are for legitimate hosting resale. Abuse, fraud, prohibited content or attempts to exceed limits can lead to suspension. Supplier and panel credentials remain private to RainyCart; the Reseller API never exposes them.</div>
    </div>
  );
}
