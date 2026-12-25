import type { Metadata } from 'next';
import { BarChart3, TrendingUp } from 'lucide-react';
import { RevenueChart } from '@/components/admin/revenue-chart';
import { EmptyState, PageHeader } from '@/components/ui';
import { canViewSection, requireAdminPage } from '@/lib/admin';
import { formatMoney, roundMoney } from '@/lib/format';
import { prisma } from '@/lib/prisma';

export const dynamic = 'force-dynamic';
export const metadata: Metadata = { title: 'Admin Reports' };

const GATEWAY_LABELS: Record<string, string> = { famgateway: 'FamGateway UPI', nowpayments: 'NOWPayments crypto', wallet: 'Wallet' };

export default async function AdminReportsPage() {
  const viewer = await requireAdminPage();
  if (!canViewSection(viewer, 'reports')) return <div className="card-base"><EmptyState icon={BarChart3} title="No access" description="Your role does not include reports.view." /></div>;
  const now = new Date();
  const start = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth() - 11, 1));
  const monthStart = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), 1));

  const [payments, productTotals, gatewayTotals, invoicesPaid, invoicesOpen, customers, newCustomers, upcomingRenewals, servicesByCategory, affiliateCommissions] = await Promise.all([
    prisma.payment.findMany({ where: { status: 'SUCCESS', verifiedAt: { gte: start } }, select: { verifiedAt: true, createdAt: true, baseCurrencyAmount: true, gateway: true } }),
    prisma.orderItem.groupBy({ by: ['productName'], where: { order: { status: { in: ['PAID', 'PROVISIONING', 'ACTIVE', 'SUSPENDED', 'EXPIRED'] } } }, _sum: { basePriceUsd: true }, _count: { _all: true }, orderBy: { _sum: { basePriceUsd: 'desc' } }, take: 10 }),
    prisma.payment.groupBy({ by: ['gateway'], where: { status: 'SUCCESS' }, _sum: { baseCurrencyAmount: true }, _count: { _all: true } }),
    prisma.invoice.aggregate({ where: { status: 'PAID' }, _sum: { baseTotalUsd: true }, _count: { _all: true } }),
    prisma.invoice.aggregate({ where: { status: { in: ['OPEN', 'OVERDUE'] } }, _sum: { baseTotalUsd: true }, _count: { _all: true } }),
    prisma.user.count({ where: { role: { key: 'CUSTOMER' }, status: 'ACTIVE' } }),
    prisma.user.count({ where: { role: { key: 'CUSTOMER' }, createdAt: { gte: start } } }),
    prisma.renewal.aggregate({ where: { status: 'PAID', paidAt: { gte: monthStart } }, _sum: { amountUsd: true }, _count: { _all: true } }),
    prisma.hostingService.groupBy({ by: ['type'], where: { status: 'ACTIVE' }, _count: { _all: true } }),
    prisma.commission.aggregate({ _sum: { amountUsd: true }, _count: { _all: true } }),
  ]);

  const months: { key: string; month: string; revenue: number; orders: number }[] = [];
  for (let i = 11; i >= 0; i -= 1) {
    const d = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth() - i, 1));
    months.push({ key: `${d.getUTCFullYear()}-${d.getUTCMonth()}`, month: d.toLocaleDateString('en-GB', { month: 'short', timeZone: 'UTC' }), revenue: 0, orders: 0 });
  }
  for (const payment of payments) {
    const date = payment.verifiedAt ?? payment.createdAt;
    const bucket = months.find((m) => m.key === `${date.getUTCFullYear()}-${date.getUTCMonth()}`);
    if (bucket) { bucket.revenue = roundMoney(bucket.revenue + Number(payment.baseCurrencyAmount)); bucket.orders += 1; }
  }
  const yearRevenue = roundMoney(months.reduce((sum, m) => sum + m.revenue, 0));
  const gatewaySum = gatewayTotals.reduce((sum, row) => sum + Number(row._sum.baseCurrencyAmount ?? 0), 0) || 1;

  return (
    <div>
      <PageHeader title="Reports" description="Revenue, renewals, customers and product performance from real database records. All revenue is shown in USD base value to keep reporting consistent across display currencies." />
      <div className="mb-6 grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <div className="card-base p-5"><p className="text-[10px] font-bold uppercase tracking-wider text-muted">Collected · last 12 months</p><p className="mt-1 font-display text-2xl font-extrabold tracking-tight text-ink">{formatMoney(yearRevenue, 'USD')}</p><p className="mt-1 text-[11px] text-muted">{payments.length} verified payment{payments.length === 1 ? '' : 's'}</p></div>
        <div className="card-base p-5"><p className="text-[10px] font-bold uppercase tracking-wider text-muted">Paid invoices</p><p className="mt-1 font-display text-2xl font-extrabold tracking-tight text-ink">{formatMoney(Number(invoicesPaid._sum.baseTotalUsd ?? 0), 'USD')}</p><p className="mt-1 text-[11px] text-muted">{invoicesPaid._count._all} invoices</p></div>
        <div className="card-base p-5"><p className="text-[10px] font-bold uppercase tracking-wider text-muted">Outstanding invoices</p><p className="mt-1 font-display text-2xl font-extrabold tracking-tight text-ink">{formatMoney(Number(invoicesOpen._sum.baseTotalUsd ?? 0), 'USD')}</p><p className="mt-1 text-[11px] text-muted">{invoicesOpen._count._all} open or overdue</p></div>
        <div className="card-base p-5"><p className="text-[10px] font-bold uppercase tracking-wider text-muted">Renewals paid this month</p><p className="mt-1 font-display text-2xl font-extrabold tracking-tight text-ink">{formatMoney(Number(upcomingRenewals._sum.amountUsd ?? 0), 'USD')}</p><p className="mt-1 text-[11px] text-muted">{upcomingRenewals._count._all} renewal{upcomingRenewals._count._all === 1 ? '' : 's'} · {formatMoney(Number(affiliateCommissions._sum.amountUsd ?? 0), 'USD')} affiliate commissions</p></div>
      </div>

      <section className="card-base p-5 sm:p-6">
        <div className="mb-4 flex flex-wrap items-end justify-between gap-3"><div><h2 className="font-display text-base font-bold text-ink">Revenue · last 12 months</h2><p className="mt-0.5 text-xs text-muted">Verified payments converted to USD at each order&apos;s base value.</p></div><span className="flex items-center gap-1.5 text-xs font-bold text-brand"><TrendingUp className="h-4 w-4" /> {yearRevenue > 0 ? `${formatMoney(yearRevenue, 'USD')} collected` : 'No revenue yet'}</span></div>
        {payments.length === 0 ? <div className="flex h-[240px] flex-col items-center justify-center rounded-xl border border-dashed border-line text-center"><BarChart3 className="h-7 w-7 text-muted/50" /><p className="mt-2 text-sm font-bold text-ink">No verified payments yet</p><p className="mt-1 max-w-sm text-xs text-muted">The chart fills as soon as payments are verified through FamGateway, NOWPayments or wallet.</p></div> : <RevenueChart data={months.map(({ month, revenue, orders }) => ({ month, revenue, orders }))} />}
      </section>

      <div className="mt-6 grid gap-6 xl:grid-cols-2">
        <section className="card-base p-5 sm:p-6">
          <h2 className="font-display text-base font-bold text-ink">Payment mix</h2>
          <ul className="mt-4 space-y-3">
            {gatewayTotals.length === 0 && <li className="text-xs text-muted">No verified payments yet.</li>}
            {gatewayTotals.map((row) => {
              const amount = Number(row._sum.baseCurrencyAmount ?? 0);
              const percent = Math.round((amount / gatewaySum) * 100);
              return <li key={row.gateway}><div className="flex justify-between gap-3 text-xs"><span className="font-bold text-ink">{GATEWAY_LABELS[row.gateway] ?? row.gateway}</span><span className="text-muted">{formatMoney(amount, 'USD')} · {percent}%</span></div><div className="mt-1.5 h-2 overflow-hidden rounded-full bg-elevated"><div className="h-full rounded-full bg-brand" style={{ width: `${Math.max(percent, 2)}%` }} /></div><p className="mt-1 text-[10px] text-muted">{row._count._all} payments</p></li>;
            })}
          </ul>
        </section>
        <section className="card-base p-5 sm:p-6">
          <h2 className="font-display text-base font-bold text-ink">Active services by category</h2>
          <ul className="mt-4 space-y-3">
            {servicesByCategory.length === 0 && <li className="text-xs text-muted">No active services yet.</li>}
            {servicesByCategory.map((row) => <li key={row.type} className="flex items-center justify-between gap-3 rounded-xl border border-line bg-elevated/40 px-3.5 py-2.5 text-xs"><span className="font-bold text-ink">{row.type.replace('_', ' ')}</span><span className="text-muted">{row._count._all} active</span></li>)}
          </ul>
          <p className="mt-4 border-t border-line pt-3 text-[11px] text-muted">Customers: {customers} active · {newCustomers} new in the last 12 months.</p>
        </section>
      </div>

      <section className="card-base mt-6 overflow-hidden">
        <div className="border-b border-line px-5 py-4 sm:px-6"><h2 className="font-display text-base font-bold text-ink">Top products by paid order value</h2><p className="mt-0.5 text-xs text-muted">USD base value of order items on paid and active orders.</p></div>
        {productTotals.length === 0 ? <p className="px-5 py-8 text-center text-sm text-muted">No paid product orders yet. Product performance appears after the first verified order.</p> : (
          <div className="overflow-x-auto">
            <table className="w-full min-w-[520px] text-left text-xs">
              <thead><tr className="border-b border-line bg-elevated/40 text-[10px] font-bold uppercase tracking-wider text-muted"><th className="px-5 py-3">Product</th><th className="px-5 py-3">Orders</th><th className="px-5 py-3 text-right">USD base value</th></tr></thead>
              <tbody>{productTotals.map((row) => <tr key={row.productName} className="border-b border-line/60 last:border-0"><td className="px-5 py-3 font-bold text-ink">{row.productName}</td><td className="px-5 py-3 text-muted">{row._count._all}</td><td className="px-5 py-3 text-right font-bold text-ink">{formatMoney(Number(row._sum.basePriceUsd ?? 0), 'USD')}</td></tr>)}</tbody>
            </table>
          </div>
        )}
      </section>
    </div>
  );
}
