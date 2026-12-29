import Link from 'next/link';
import type { Metadata } from 'next';
import { AlertTriangle, ArrowRight, ArrowUpRight, Boxes, CheckCircle2, CircleDollarSign, Clock, CreditCard, FileText, LifeBuoy, PackageX, Server, TrendingUp, Users, Wallet } from 'lucide-react';
import { RevenueChart } from '@/components/admin/revenue-chart';
import { Stagger } from '@/components/motion';
import { Badge, PageHeader, StatusBadge } from '@/components/ui';
import { requireAdminPage } from '@/lib/admin';
import { BILLING_CYCLES, ORDER_STATUS_LABELS, type BillingCycleCode } from '@/lib/constants';
import { formatDate, formatMoney, relativeTime, roundMoney, titleCase } from '@/lib/format';
import { prisma } from '@/lib/prisma';
import { cn } from '@/lib/utils';

export const dynamic = 'force-dynamic';
export const metadata: Metadata = { title: 'Admin Overview' };

const GATEWAY_LABELS: Record<string, string> = { famgateway: 'FamGateway UPI', nowpayments: 'NOWPayments crypto', wallet: 'Wallet' };

export default async function AdminOverviewPage() {
  await requireAdminPage();
  const now = new Date();
  const todayStart = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate()));
  const monthStart = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), 1));
  const sixMonthsAgo = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth() - 5, 1));

  const [revenueTotal, revenueMonth, revenueToday, failedPayments, walletTxCount, customers, activeServices, pendingOrders, failedProvisioning, pendingPayments, suspendedServices, breakdownRaw, chartPayments, recentActivity, activeServiceRows, openTickets, totalCustomers, bannedCustomers, totalOrders, pendingInvoices, successfulPayments] = await Promise.all([
    prisma.payment.aggregate({ where: { status: 'SUCCESS' }, _sum: { baseCurrencyAmount: true } }),
    prisma.payment.aggregate({ where: { status: 'SUCCESS', verifiedAt: { gte: monthStart } }, _sum: { baseCurrencyAmount: true } }),
    prisma.payment.aggregate({ where: { status: 'SUCCESS', verifiedAt: { gte: todayStart } }, _sum: { baseCurrencyAmount: true } }),
    prisma.payment.count({ where: { status: { in: ['FAILED', 'UNDERPAID', 'EXPIRED'] } } }),
    prisma.walletTransaction.count(),
    prisma.user.count({ where: { role: { key: 'CUSTOMER' }, status: 'ACTIVE' } }),
    prisma.hostingService.count({ where: { status: 'ACTIVE' } }),
    prisma.order.count({ where: { status: 'PENDING_PAYMENT' } }),
    prisma.order.count({ where: { status: 'PROVISIONING_FAILED' } }),
    prisma.payment.count({ where: { status: 'PENDING' } }),
    prisma.hostingService.count({ where: { status: { in: ['SUSPENDED', 'EXPIRED'] } } }),
    prisma.payment.groupBy({ by: ['gateway'], where: { status: 'SUCCESS' }, _sum: { baseCurrencyAmount: true }, _count: { _all: true } }),
    prisma.payment.findMany({ where: { status: 'SUCCESS', verifiedAt: { gte: sixMonthsAgo } }, select: { verifiedAt: true, createdAt: true, baseCurrencyAmount: true } }),
    prisma.auditLog.findMany({ orderBy: { createdAt: 'desc' }, take: 9, include: { user: { select: { name: true, role: { select: { name: true } } } } } }),
    prisma.hostingService.findMany({ where: { status: 'ACTIVE' }, select: { billingCycle: true, configuration: true, product: { select: { supplierCostUsd: true } } } }),
    prisma.supportTicket.count({ where: { status: { in: ['OPEN', 'PENDING'] } } }),
    prisma.user.count({ where: { role: { key: 'CUSTOMER' } } }),
    prisma.user.count({ where: { role: { key: 'CUSTOMER' }, status: 'BANNED' } }),
    prisma.order.count(),
    prisma.invoice.count({ where: { status: { in: ['OPEN', 'OVERDUE'] } } }),
    prisma.payment.count({ where: { status: 'SUCCESS' } }),
  ]);

  const revenueTotalUsd = Number(revenueTotal._sum.baseCurrencyAmount ?? 0);
  const revenueMonthUsd = Number(revenueMonth._sum.baseCurrencyAmount ?? 0);
  const revenueTodayUsd = Number(revenueToday._sum.baseCurrencyAmount ?? 0);
  let mrrUsd = 0;
  let supplierExpenseUsd = 0;
  for (const service of activeServiceRows) {
    const config = (service.configuration ?? {}) as Record<string, unknown>;
    const months = BILLING_CYCLES[service.billingCycle as BillingCycleCode]?.months ?? 1;
    const renewal = Number(config.renewalBaseUsd ?? 0);
    mrrUsd += renewal > 0 ? renewal / months : 0;
    supplierExpenseUsd += Number(service.product?.supplierCostUsd ?? 0);
  }
  const estimatedProfitUsd = roundMoney(mrrUsd - supplierExpenseUsd);

  const months: { key: string; month: string; revenue: number; orders: number }[] = [];
  for (let i = 5; i >= 0; i -= 1) {
    const d = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth() - i, 1));
    months.push({ key: `${d.getUTCFullYear()}-${d.getUTCMonth()}`, month: d.toLocaleDateString('en-GB', { month: 'short', timeZone: 'UTC' }), revenue: 0, orders: 0 });
  }
  for (const payment of chartPayments) {
    const date = payment.verifiedAt ?? payment.createdAt;
    const key = `${date.getUTCFullYear()}-${date.getUTCMonth()}`;
    const bucket = months.find((m) => m.key === key);
    if (bucket) {
      bucket.revenue = roundMoney(bucket.revenue + Number(payment.baseCurrencyAmount));
      bucket.orders += 1;
    }
  }
  const breakdown = breakdownRaw
    .map((row) => ({ gateway: row.gateway, label: GATEWAY_LABELS[row.gateway] ?? row.gateway, amountUsd: Number(row._sum.baseCurrencyAmount ?? 0), count: row._count._all }))
    .sort((a, b) => b.amountUsd - a.amountUsd);
  const breakdownTotal = breakdown.reduce((sum, row) => sum + row.amountUsd, 0) || 1;

  const stats = [
    { label: 'Total revenue', value: formatMoney(revenueTotalUsd, 'USD'), sub: 'Verified payments, USD base value', icon: CircleDollarSign, tone: 'brand' as const, href: '/admin/transactions' },
    { label: "Today's revenue", value: formatMoney(revenueTodayUsd, 'USD'), sub: 'Verified payments since 00:00 UTC', icon: TrendingUp, tone: 'brand' as const, href: '/admin/transactions' },
    { label: 'Revenue this month', value: formatMoney(revenueMonthUsd, 'USD'), sub: `Since ${formatDate(monthStart, { day: 'numeric', month: 'short' })}`, icon: TrendingUp, tone: 'brand' as const, href: '/admin/reports' },
    { label: 'Total customers', value: String(totalCustomers), sub: 'All customer accounts', icon: Users, tone: 'neutral' as const, href: '/admin/customers' },
    { label: 'Active customers', value: String(customers), sub: 'Customer accounts in active status', icon: Users, tone: 'brand' as const, href: '/admin/customers' },
    { label: 'Banned customers', value: String(bannedCustomers), sub: 'Accounts blocked from login, orders and services', icon: AlertTriangle, tone: bannedCustomers > 0 ? ('danger' as const) : ('neutral' as const), href: '/admin/customers' },
    { label: 'Total orders', value: String(totalOrders), sub: 'All orders in every state', icon: Boxes, tone: 'neutral' as const, href: '/admin/orders' },
    { label: 'Pending orders', value: String(pendingOrders), sub: 'Awaiting payment', icon: Clock, tone: pendingOrders > 0 ? ('warning' as const) : ('neutral' as const), href: '/admin/orders?status=PENDING_PAYMENT' },
    { label: 'Active services', value: String(activeServices), sub: 'VPS, RDP, dedicated and game services', icon: Server, tone: 'info' as const, href: '/admin/soulixer' },
    { label: 'Pending invoices', value: String(pendingInvoices), sub: 'Open or overdue invoices', icon: FileText, tone: pendingInvoices > 0 ? ('warning' as const) : ('neutral' as const), href: '/admin/invoices' },
    { label: 'Successful payments', value: String(successfulPayments), sub: 'Verified successful gateway or wallet payments', icon: CheckCircle2, tone: 'brand' as const, href: '/admin/transactions' },
    { label: 'Failed payments', value: String(failedPayments), sub: 'Failed, underpaid or expired gateway payments', icon: CreditCard, tone: failedPayments > 0 ? ('danger' as const) : ('neutral' as const), href: '/admin/transactions' },
    { label: 'Pending support tickets', value: String(openTickets), sub: 'Open or pending tickets awaiting staff', icon: LifeBuoy, tone: openTickets > 0 ? ('warning' as const) : ('neutral' as const), href: '/admin/tickets' },
    { label: 'Wallet transactions', value: String(walletTxCount), sub: 'Ledger movements across customer wallets', icon: Wallet, tone: 'neutral' as const, href: '/admin/wallets' },
    { label: 'Pending payments', value: String(pendingPayments), sub: 'Gateway sessions not yet settled', icon: CreditCard, tone: pendingPayments > 0 ? ('warning' as const) : ('neutral' as const), href: '/admin/transactions?status=PENDING' },
    { label: 'Failed provisioning', value: String(failedProvisioning), sub: 'Orders needing a retry or manual setup', icon: PackageX, tone: failedProvisioning > 0 ? ('danger' as const) : ('neutral' as const), href: '/admin/orders?status=PROVISIONING_FAILED' },
    { label: 'Suspended services', value: String(suspendedServices), sub: 'Services suspended or expired', icon: AlertTriangle, tone: suspendedServices > 0 ? ('danger' as const) : ('neutral' as const), href: '/admin/orders' },
    { label: 'Supplier expenses / mo', value: formatMoney(roundMoney(supplierExpenseUsd), 'USD'), sub: 'Configured supplier costs for active services', icon: Boxes, tone: 'neutral' as const, href: '/admin/suppliers' },
    { label: 'Estimated monthly profit', value: formatMoney(estimatedProfitUsd, 'USD'), sub: `MRR ${formatMoney(roundMoney(mrrUsd), 'USD')} − supplier cost`, icon: Wallet, tone: estimatedProfitUsd >= 0 ? 'brand' as const : ('danger' as const), href: '/admin/reports' },
  ];

  return (
    <div>
      <PageHeader title="Overview" description="A real-time view of revenue, infrastructure and operational health. All figures come from verified payments and database records — nothing is simulated." />

      <Stagger className="grid gap-4 sm:grid-cols-2 xl:grid-cols-5" gap={50}>
        {stats.map((stat) => {
          const tones = { brand: 'border-brand/25 bg-brand-soft text-brand', info: 'border-info/25 bg-info/10 text-info', warning: 'border-warning/25 bg-warning/10 text-warning', danger: 'border-danger/25 bg-danger/10 text-danger', neutral: 'border-line bg-elevated text-muted' };
          return (
            <Link key={stat.label} href={stat.href} data-stagger className="group card-base p-4 transition-all duration-300 hover:-translate-y-0.5 hover:border-brand/35">
              <div className="flex items-start justify-between gap-2">
                <span className={cn('flex h-9 w-9 items-center justify-center rounded-xl border', tones[stat.tone])}><stat.icon className="h-4 w-4" /></span>
                <ArrowUpRight className="h-3.5 w-3.5 text-muted/50 transition group-hover:text-brand" />
              </div>
              <p className="mt-3.5 font-display text-[22px] font-extrabold leading-tight tracking-[-0.035em] text-ink">{stat.value}</p>
              <p className="mt-0.5 text-xs font-bold text-ink/90">{stat.label}</p>
              <p className="mt-0.5 text-[10px] leading-relaxed text-muted">{stat.sub}</p>
            </Link>
          );
        })}
      </Stagger>

      <div className="mt-6 grid gap-6 xl:grid-cols-[1.3fr_0.7fr]">
        <section className="card-base p-5 sm:p-6">
          <div className="mb-4 flex flex-wrap items-end justify-between gap-3">
            <div>
              <h2 className="font-display text-base font-bold text-ink">Collected revenue · last 6 months</h2>
              <p className="mt-0.5 text-xs text-muted">Verified payments only, converted to USD at each order&apos;s base value.</p>
            </div>
            <Badge variant="outline">{months.reduce((sum, month) => sum + month.orders, 0)} paid orders</Badge>
          </div>
          {chartPayments.length === 0 ? (
            <div className="flex h-[240px] flex-col items-center justify-center rounded-xl border border-dashed border-line text-center">
              <TrendingUp className="h-7 w-7 text-muted/50" />
              <p className="mt-2 text-sm font-bold text-ink">No verified revenue yet</p>
              <p className="mt-1 max-w-xs text-xs text-muted">Once a customer completes a verified payment, the chart and payment breakdown fill from real database records.</p>
            </div>
          ) : (
            <RevenueChart data={months.map(({ month, revenue, orders }) => ({ month, revenue, orders }))} />
          )}
        </section>

        <section className="card-base p-5 sm:p-6">
          <h2 className="font-display text-base font-bold text-ink">Payment method breakdown</h2>
          <p className="mt-0.5 text-xs text-muted">Share of verified revenue by gateway.</p>
          {breakdown.length === 0 ? (
            <p className="mt-6 rounded-xl border border-dashed border-line px-4 py-8 text-center text-xs text-muted">No successful payments yet. Breakdown appears after the first verified payment.</p>
          ) : (
            <ul className="mt-5 space-y-4">
              {breakdown.map((row, index) => {
                const percent = Math.round((row.amountUsd / breakdownTotal) * 100);
                const colors = ['bg-brand', 'bg-info', 'bg-warning', 'bg-purple-400'];
                return (
                  <li key={row.gateway}>
                    <div className="flex items-center justify-between gap-3 text-xs"><span className="font-bold text-ink">{row.label}</span><span className="text-muted">{formatMoney(row.amountUsd, 'USD')} · {percent}%</span></div>
                    <div className="mt-1.5 h-2 overflow-hidden rounded-full bg-elevated"><div className={cn('h-full rounded-full', colors[index % colors.length])} style={{ width: `${Math.max(percent, 2)}%` }} /></div>
                    <p className="mt-1 text-[10px] text-muted">{row.count} verified payment{row.count === 1 ? '' : 's'}</p>
                  </li>
                );
              })}
            </ul>
          )}
          <div className="mt-6 rounded-xl border border-line bg-elevated/40 px-3.5 py-3 text-[11px] leading-relaxed text-muted">
            <strong className="text-ink">Settlement note:</strong> FamGateway settles INR, NOWPayments settles USD and wallet payments settle in USD. Revenue above is the USD base value recorded at payment verification.
          </div>
        </section>
      </div>

      <section className="card-base mt-6 overflow-hidden">
        <div className="flex items-center justify-between gap-3 border-b border-line px-5 py-4 sm:px-6">
          <div><h2 className="font-display text-base font-bold text-ink">Recent activity</h2><p className="mt-0.5 text-xs text-muted">Audit trail of staff and customer actions across the platform.</p></div>
          <Link href="/admin/activity" className="inline-flex items-center gap-1 text-xs font-bold text-brand hover:underline">Full log <ArrowRight className="h-3.5 w-3.5" /></Link>
        </div>
        {recentActivity.length === 0 ? (
          <p className="px-5 py-8 text-center text-sm text-muted">No activity recorded yet. Orders, payments and admin changes are written here automatically.</p>
        ) : (
          <div className="divide-y divide-line">
            {recentActivity.map((entry) => (
              <div key={entry.id} className="flex flex-wrap items-center gap-x-3 gap-y-1 px-5 py-3 sm:px-6">
                <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-lg bg-elevated text-[10px] font-bold text-brand">{(entry.user?.name ?? 'S').charAt(0).toUpperCase()}</span>
                <div className="min-w-0 flex-1"><p className="truncate text-xs font-semibold text-ink"><span className="font-mono text-[11px] text-brand">{entry.action}</span> {entry.entity ? `· ${entry.entity}` : ''}</p><p className="mt-0.5 text-[10px] text-muted">{entry.user ? `${entry.user.name} (${entry.user.role.name})` : 'System'} · {relativeTime(entry.createdAt)}</p></div>
                {entry.entityId && <span className="hidden font-mono text-[10px] text-muted sm:inline">{entry.entityId.slice(0, 10)}</span>}
              </div>
            ))}
          </div>
        )}
      </section>
    </div>
  );
}
