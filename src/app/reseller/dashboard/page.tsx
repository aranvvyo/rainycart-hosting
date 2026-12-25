import Link from 'next/link';
import { redirect } from 'next/navigation';
import type { Metadata } from 'next';
import { ArrowRight, BarChart3, Boxes, Code2, Globe2, KeyRound, LifeBuoy, Server, Wallet } from 'lucide-react';
import { ResellerKeysManager, type ResellerKeyRow } from '@/components/reseller-client';
import { Badge, ButtonLink, EmptyState, PageHeader, StatusBadge } from '@/components/ui';
import { getViewer } from '@/lib/auth';
import { ORDER_STATUS_LABELS, type CurrencyCode } from '@/lib/constants';
import { formatDate, formatMoney, relativeTime, titleCase } from '@/lib/format';
import { prisma } from '@/lib/prisma';

export const dynamic = 'force-dynamic';
export const metadata: Metadata = { title: 'Reseller Dashboard' };

export default async function ResellerDashboardPage() {
  const viewer = await getViewer();
  if (!viewer) redirect('/login?next=/reseller/dashboard');
  const reseller = await prisma.reseller.findUnique({
    where: { userId: viewer.id },
    include: {
      apiKeys: { where: { isActive: true }, orderBy: { createdAt: 'desc' } },
      orders: { orderBy: { createdAt: 'desc' }, take: 10, include: { items: true, services: { select: { id: true, status: true } } } },
    },
  });
  if (!reseller || reseller.status !== 'ACTIVE') redirect('/reseller');

  const monthStart = new Date(Date.UTC(new Date().getUTCFullYear(), new Date().getUTCMonth(), 1));
  const keyIds = reseller.apiKeys.map((key) => key.id);
  const [servicesCount, monthOrders, usage, products] = await Promise.all([
    prisma.hostingService.count({ where: { resellerId: reseller.id } }),
    prisma.order.count({ where: { resellerId: reseller.id, createdAt: { gte: monthStart } } }),
    keyIds.length > 0 ? prisma.resellerApiUsage.aggregate({ where: { apiKeyId: { in: keyIds }, windowStart: { gte: monthStart } }, _sum: { count: true } }) : Promise.resolve({ _sum: { count: 0 } }),
    prisma.product.findMany({ where: { isActive: true }, orderBy: [{ sortOrder: 'asc' }, { createdAt: 'asc' }], include: { configurations: { orderBy: { sortOrder: 'asc' } } } }),
  ]);
  const discount = Number(reseller.wholesaleDiscountPercent);
  const factor = 1 - discount / 100;
  const keys: ResellerKeyRow[] = reseller.apiKeys.map((key) => ({ id: key.id, label: key.label, keyPrefix: key.keyPrefix, createdAt: key.createdAt.toISOString(), lastUsedAt: key.lastUsedAt?.toISOString() ?? null, requestCount: key.requestCount }));
  const apiRequests = Number(usage._sum?.count ?? 0);
  const apiBase = `${(process.env.APP_URL || 'http://localhost:3000').replace(/\/+$/, '')}/api/v1/reseller`;

  return (
    <div>
      <PageHeader
        title={reseller.companyName || 'Reseller dashboard'}
        description={`Wholesale partner since ${formatDate(reseller.approvedAt ?? reseller.createdAt)}. Manage API keys, review orders and check wallet balance and usage limits.`}
        actions={<><ButtonLink href="/reseller/docs" size="md" variant="secondary"><Code2 className="h-4 w-4" /> API docs</ButtonLink><ButtonLink href="/dashboard/tickets/new" size="md"><LifeBuoy className="h-4 w-4" /> Contact support</ButtonLink></>}
      />

      <div className="mb-6 grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <div className="rounded-2xl border border-brand/30 bg-gradient-to-br from-brand-soft to-card p-5 shadow-soft">
          <div className="flex items-center justify-between"><span className="flex h-9 w-9 items-center justify-center rounded-xl border border-brand/25 bg-brand/15 text-brand"><Wallet className="h-4 w-4" /></span><Badge variant="success">USD</Badge></div>
          <p className="mt-4 font-display text-[28px] font-extrabold leading-none tracking-[-0.04em] text-ink">{formatMoney(Number(reseller.walletBalanceUsd), 'USD')}</p>
          <p className="mt-1.5 text-xs font-bold text-ink/90">Reseller wallet</p>
          <p className="mt-1 text-[10px] leading-relaxed text-muted">API orders are debited instantly from this balance. Ask an administrator to add funds.</p>
        </div>
        <div className="card-base p-5"><span className="flex h-9 w-9 items-center justify-center rounded-xl border border-line bg-elevated text-brand"><BarChart3 className="h-4 w-4" /></span><p className="mt-4 font-display text-[28px] font-extrabold leading-none tracking-[-0.04em] text-ink">{discount}%</p><p className="mt-1.5 text-xs font-bold text-ink/90">Wholesale discount</p><p className="mt-1 text-[10px] leading-relaxed text-muted">{reseller.customMarginPercent !== null ? `Suggested markup ${Number(reseller.customMarginPercent)}%.` : 'Applied to the retail price before cycle discounts.'}</p></div>
        <div className="card-base p-5"><span className="flex h-9 w-9 items-center justify-center rounded-xl border border-line bg-elevated text-brand"><Boxes className="h-4 w-4" /></span><p className="mt-4 font-display text-[28px] font-extrabold leading-none tracking-[-0.04em] text-ink">{monthOrders} <span className="text-base font-bold text-muted">/ {reseller.monthlyOrderLimit}</span></p><p className="mt-1.5 text-xs font-bold text-ink/90">Orders this month</p><p className="mt-1 text-[10px] leading-relaxed text-muted">{servicesCount} service{servicesCount === 1 ? '' : 's'} created through your reseller account.</p></div>
        <div className="card-base p-5"><span className="flex h-9 w-9 items-center justify-center rounded-xl border border-line bg-elevated text-brand"><KeyRound className="h-4 w-4" /></span><p className="mt-4 font-display text-[28px] font-extrabold leading-none tracking-[-0.04em] text-ink">{apiRequests}</p><p className="mt-1.5 text-xs font-bold text-ink/90">API requests this month</p><p className="mt-1 text-[10px] leading-relaxed text-muted">Rate limit {reseller.rateLimitPerMinute} requests per minute per account.</p></div>
      </div>

      <div className="space-y-6">
        <ResellerKeysManager keys={keys} />

        <div className="rounded-2xl border border-line bg-card px-4 py-3.5 text-xs leading-relaxed text-muted shadow-soft">
          <strong className="text-ink">API base URL:</strong> <code className="break-all font-mono text-[11px] text-brand">{apiBase}</code> · authenticate with <code className="rounded bg-elevated px-1.5 py-0.5 font-mono text-[11px] text-ink">X-API-Key</code>. Start with <code className="font-mono text-[11px] text-ink">GET /products</code>, then <code className="font-mono text-[11px] text-ink">POST /orders</code>. Full examples are in the <Link href="/reseller/docs" className="font-bold text-brand hover:underline">API documentation</Link>.
        </div>

        <div className="grid gap-6 xl:grid-cols-[1.15fr_0.85fr]">
          <section className="card-base overflow-hidden">
            <div className="flex items-center justify-between gap-3 border-b border-line px-5 py-4 sm:px-6">
              <div><h2 className="font-display text-base font-bold text-ink">Recent reseller orders</h2><p className="mt-0.5 text-xs text-muted">Orders created through the Reseller API and paid from your wallet.</p></div>
              <Badge variant="outline">{reseller.orders.length} latest</Badge>
            </div>
            {reseller.orders.length === 0 ? (
              <EmptyState compact icon={Boxes} title="No reseller orders yet" description="Create your first API order with POST /orders. Paid orders appear here with their services and provisioning status." action={<ButtonLink href="/reseller/docs" size="sm">View API examples <ArrowRight className="h-3.5 w-3.5" /></ButtonLink>} />
            ) : (
              <div className="divide-y divide-line">
                {reseller.orders.map((order) => (
                  <div key={order.id} className="flex flex-wrap items-center gap-x-4 gap-y-2 px-5 py-3.5 sm:px-6">
                    <div className="min-w-0 flex-1">
                      <div className="flex flex-wrap items-center gap-2"><span className="font-mono text-xs font-bold text-ink">{order.orderNumber}</span><StatusBadge status={order.status} label={ORDER_STATUS_LABELS[order.status] ?? titleCase(order.status)} /></div>
                      <p className="mt-1 truncate text-[11px] text-muted">{order.items.map((item) => item.productName).join(', ') || 'Order'}{order.customerEmail ? ` · for ${order.customerName || order.customerEmail}` : ''} · {relativeTime(order.createdAt)}</p>
                      {order.provisioningError && <p className="mt-0.5 truncate text-[10px] font-semibold text-warning">{order.provisioningError}</p>}
                    </div>
                    <div className="text-right"><p className="text-sm font-bold text-ink">{formatMoney(Number(order.total), order.currency as CurrencyCode)}</p><p className="mt-0.5 text-[10px] text-muted">{order.services.length} service{order.services.length === 1 ? '' : 's'} · base {formatMoney(Number(order.baseTotalUsd), 'USD')}</p></div>
                    {order.services[0] && <Link href={`/dashboard/services/${order.services[0].id}`} className="inline-flex h-8 items-center gap-1 rounded-lg border border-line bg-elevated/40 px-3 text-[11px] font-bold text-ink transition hover:border-brand/40">Service <ArrowRight className="h-3 w-3" /></Link>}
                  </div>
                ))}
              </div>
            )}
          </section>

          <section className="card-base overflow-hidden">
            <div className="border-b border-line px-5 py-4 sm:px-6"><h2 className="flex items-center gap-2 font-display text-base font-bold text-ink"><Globe2 className="h-4 w-4 text-brand" /> Wholesale catalogue</h2><p className="mt-0.5 text-xs text-muted">Starting wholesale price per month ({discount}% off the lowest retail plan).</p></div>
            {products.length === 0 ? <EmptyState compact icon={Server} title="No active products" description="Products added by administrators will appear here." /> : (
              <div className="divide-y divide-line">
                {products.map((product) => {
                  const cheapest = product.configurations.reduce<{ price: number; name: string } | null>((best, config) => {
                    const price = Number(product.basePriceUsd) + Number(config.priceDeltaUsd);
                    return !best || price < best.price ? { price, name: config.name } : best;
                  }, null);
                  const available = product.configurations.length > 0 && (product.fulfillment !== 'PTERODACTYL' || Boolean(product.pterodactylPanelId && product.pterodactylLocationId && product.pterodactylNestId && product.eggId)) && product.fulfillment !== 'SUPPLIER';
                  return (
                    <div key={product.id} className="flex items-center gap-3 px-5 py-3 sm:px-6">
                      <div className="min-w-0 flex-1">
                        <p className="truncate text-xs font-bold text-ink">{product.name}</p>
                        <p className="mt-0.5 text-[10px] text-muted">{product.category.replace('_', ' ')} · {product.fulfillment === 'PTERODACTYL' ? 'Auto-provisioned' : 'Manual fulfilment'}{cheapest ? ` · from ${cheapest.name}` : ''}</p>
                      </div>
                      <div className="text-right">
                        {cheapest ? <p className="text-xs font-bold text-ink">{formatMoney(Math.round((cheapest.price * factor + Number.EPSILON) * 100) / 100, 'USD')}<span className="text-[10px] font-normal text-muted">/mo</span></p> : <p className="text-[11px] text-muted">No plans</p>}
                        <Badge variant={available ? 'success' : 'warning'} className="mt-1">{available ? 'Available' : 'Unavailable'}</Badge>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </section>
        </div>

        <div className="grid gap-4 sm:grid-cols-3">
          <Link href="/reseller/docs" className="group card-base flex items-start gap-3 p-4 transition hover:border-brand/40"><span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl border border-brand/20 bg-brand-soft text-brand"><Code2 className="h-4 w-4" /></span><span><span className="block text-sm font-bold text-ink">API documentation</span><span className="mt-0.5 block text-[11px] leading-relaxed text-muted">Endpoints, request fields, error codes and ready-to-use examples.</span></span></Link>
          <Link href="/dashboard/services" className="group card-base flex items-start gap-3 p-4 transition hover:border-brand/40"><span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl border border-brand/20 bg-brand-soft text-brand"><Server className="h-4 w-4" /></span><span><span className="block text-sm font-bold text-ink">Provisioned services</span><span className="mt-0.5 block text-[11px] leading-relaxed text-muted">Open the customer services view to inspect servers created by your orders.</span></span></Link>
          <Link href="/dashboard/tickets/new?department=Reseller" className="group card-base flex items-start gap-3 p-4 transition hover:border-brand/40"><span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl border border-brand/20 bg-brand-soft text-brand"><LifeBuoy className="h-4 w-4" /></span><span><span className="block text-sm font-bold text-ink">Reseller support</span><span className="mt-0.5 block text-[11px] leading-relaxed text-muted">Need a wallet top-up, higher limits or a custom plan? Open a reseller ticket.</span></span></Link>
        </div>
      </div>
    </div>
  );
}
