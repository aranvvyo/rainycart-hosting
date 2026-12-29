import Link from 'next/link';
import { redirect } from 'next/navigation';
import type { Metadata } from 'next';
import {
  Activity,
  ArrowRight,
  ArrowUpRight,
  Bell,
  CheckCircle2,
  Circle,
  CreditCard,
  FileText,
  LifeBuoy,
  MailWarning,
  PlusCircle,
  ReceiptText,
  Server,
  ShieldCheck,
  ShoppingBag,
  Ticket,
  Wallet,
} from 'lucide-react';
import { CategoryIcon } from '@/components/category-icon';
import { SpendChart, type SpendPoint } from '@/components/dashboard/spend-chart';
import { ResendVerificationButton } from '@/components/resend-verification';
import { Badge, ButtonLink, EmptyState, StatusBadge } from '@/components/ui';
import { getViewer } from '@/lib/auth';
import { CURRENCIES, ORDER_STATUS_LABELS, SERVICE_STATUS_LABELS, type CurrencyCode } from '@/lib/constants';
import { getEffectiveRates } from '@/lib/currency';
import { formatDate, formatMoney, relativeTime, roundMoney, titleCase } from '@/lib/format';
import { prisma } from '@/lib/prisma';
import { cn } from '@/lib/utils';

export const dynamic = 'force-dynamic';
export const metadata: Metadata = { title: 'Dashboard Overview' };

export default async function DashboardOverviewPage() {
  const viewer = await getViewer();
  if (!viewer) redirect('/login?next=/dashboard');

  const now = new Date();
  const monthStart = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), 1));
  const sixMonthsAgo = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth() - 5, 1));

  const [services, invoices, wallet, totalSpend, monthlySpend, payments, orders, pendingOrders, chartPayments, tickets, notifications, ratesResult, totalOrders, activeServiceCount, pendingServiceCount, suspendedServiceCount] = await Promise.all([
    prisma.hostingService.findMany({ where: { userId: viewer.id, archivedAt: null }, orderBy: { createdAt: 'desc' }, take: 6 }),
    prisma.invoice.findMany({ where: { userId: viewer.id, status: { in: ['OPEN', 'OVERDUE'] } } }),
    prisma.wallet.findUnique({ where: { userId: viewer.id } }),
    prisma.payment.aggregate({ where: { userId: viewer.id, status: 'SUCCESS' }, _sum: { baseCurrencyAmount: true } }),
    prisma.payment.aggregate({ where: { userId: viewer.id, status: 'SUCCESS', verifiedAt: { gte: monthStart } }, _sum: { baseCurrencyAmount: true } }),
    prisma.payment.findMany({ where: { userId: viewer.id }, orderBy: { createdAt: 'desc' }, take: 6, include: { order: { select: { orderNumber: true } } } }),
    prisma.order.findMany({ where: { userId: viewer.id }, orderBy: { createdAt: 'desc' }, take: 5, include: { items: { select: { productName: true } } } }),
    prisma.order.count({ where: { userId: viewer.id, status: 'PENDING_PAYMENT' } }),
    prisma.payment.findMany({ where: { userId: viewer.id, status: 'SUCCESS', verifiedAt: { gte: sixMonthsAgo } }, select: { verifiedAt: true, createdAt: true, baseCurrencyAmount: true } }),
    prisma.supportTicket.findMany({ where: { userId: viewer.id }, orderBy: { updatedAt: 'desc' }, take: 3 }),
    prisma.notification.findMany({ where: { userId: viewer.id }, orderBy: { createdAt: 'desc' }, take: 4 }),
    getEffectiveRates(),
    prisma.order.count({ where: { userId: viewer.id } }),
    prisma.hostingService.count({ where: { userId: viewer.id, archivedAt: null, status: 'ACTIVE' } }),
    prisma.hostingService.count({ where: { userId: viewer.id, archivedAt: null, status: { in: ['PENDING', 'PROVISIONING', 'REINSTALLING'] } } }),
    prisma.hostingService.count({ where: { userId: viewer.id, archivedAt: null, status: { in: ['SUSPENDED', 'EXPIRED'] } } }),
  ]);

  const currency = viewer.currency as CurrencyCode;
  const rate = ratesResult.rates[currency] || 1;
  const meta = CURRENCIES[currency];
  const money = (usd: number, decimals = 2) => formatMoney(roundMoney(usd * rate), currency, { decimals });

  const active = activeServiceCount;
  const pending = pendingServiceCount;
  const suspended = suspendedServiceCount;
  const accountStatusLabel = viewer.status === 'ACTIVE' ? 'Active' : viewer.status === 'BANNED' ? 'Banned' : viewer.status === 'SUSPENDED' ? 'Suspended' : 'Pending verification';
  const outstandingUsd = invoices.reduce((sum, invoice) => sum + Number(invoice.baseTotalUsd), 0);
  const walletUsd = Number(wallet?.balanceUsd ?? 0);
  const totalSpendUsd = Number(totalSpend._sum.baseCurrencyAmount ?? 0);
  const spendUsd = Number(monthlySpend._sum.baseCurrencyAmount ?? 0);
  const openTickets = tickets.filter((ticket) => ticket.status !== 'CLOSED').length;
  const unreadNotifications = notifications.filter((item) => !item.readAt).length;
  const firstName = (viewer.displayName || viewer.name).split(' ')[0];

  // Real last 6 months of verified spending, in display currency.
  const months: SpendPoint[] = [];
  for (let i = 5; i >= 0; i -= 1) {
    const d = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth() - i, 1));
    months.push({ label: d.toLocaleDateString('en-GB', { month: 'short', timeZone: 'UTC' }), value: 0, count: 0 });
  }
  const monthKeys = months.map((_, index) => {
    const d = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth() - (5 - index), 1));
    return `${d.getUTCFullYear()}-${d.getUTCMonth()}`;
  });
  for (const payment of chartPayments) {
    const date = payment.verifiedAt ?? payment.createdAt;
    const key = `${date.getUTCFullYear()}-${date.getUTCMonth()}`;
    const index = monthKeys.indexOf(key);
    if (index >= 0) {
      months[index].value = roundMoney(months[index].value + Number(payment.baseCurrencyAmount) * rate);
      months[index].count += 1;
    }
  }

  const kpis = [
    {
      label: 'Active services',
      value: String(active),
      badge: active > 0 ? 'Live' : 'None yet',
      badgeTone: active > 0 ? 'good' : 'muted',
      hint: `${services.length} recent service${services.length === 1 ? '' : 's'} · ${pending} pending`,
      icon: Server,
      accent: 'text-[#5bf0a4]',
      href: '/dashboard/services',
    },
    {
      label: 'Pending orders',
      value: String(pendingOrders),
      badge: pendingOrders > 0 ? 'Action needed' : 'Clear',
      badgeTone: pendingOrders > 0 ? 'warn' : 'good',
      hint: pendingOrders > 0 ? 'Awaiting payment confirmation' : 'No unpaid orders',
      icon: ShoppingBag,
      accent: 'text-[#f5c451]',
      href: '/dashboard/orders?status=PENDING_PAYMENT',
    },
    {
      label: 'Total orders',
      value: String(totalOrders),
      badge: totalOrders > 0 ? 'History' : 'None yet',
      badgeTone: 'muted',
      hint: `${pendingOrders} awaiting payment · ${orders.length} most recent shown`,
      icon: ReceiptText,
      accent: 'text-[#7cc7ff]',
      href: '/dashboard/orders',
    },
    {
      label: 'Total spent',
      value: money(totalSpendUsd),
      badge: `+${money(spendUsd)} this month`,
      badgeTone: 'good',
      hint: 'Verified payments, all time',
      icon: CreditCard,
      accent: 'text-[#7cc7ff]',
      href: '/dashboard/transactions',
    },
    {
      label: 'Wallet balance',
      value: money(walletUsd),
      badge: 'Available',
      badgeTone: walletUsd > 0 ? 'good' : 'muted',
      hint: outstandingUsd > 0 ? `${invoices.length} open invoice${invoices.length === 1 ? '' : 's'} · ${money(outstandingUsd)} due` : 'No unpaid invoices',
      icon: Wallet,
      accent: 'text-[#c39bff]',
      href: '/dashboard/wallet',
    },
  ];

  const checklist = [
    { done: true, label: 'Create your Swappy account', href: '/dashboard/profile' },
    { done: Boolean(viewer.emailVerifiedAt), label: 'Verify your email address', href: '/dashboard/profile' },
    { done: services.length > 0, label: 'Order your first service', href: '/pricing' },
    { done: Boolean(viewer.twoFactorEnabled), label: 'Protect your account with 2FA', href: '/dashboard/security' },
    { done: Boolean(viewer.phone), label: 'Add contact details for billing', href: '/dashboard/profile' },
  ];
  const completed = checklist.filter((item) => item.done).length;
  const statusTotal = Math.max(1, active + pending + suspended);

  return (
    <div className="space-y-5">
      {!viewer.emailVerifiedAt && (
        <div className="flex flex-col gap-3 rounded-2xl border border-warning/30 bg-warning/10 px-4 py-3.5 text-sm text-warning sm:flex-row sm:items-center sm:justify-between">
          <div className="flex items-start gap-2.5">
            <MailWarning className="mt-0.5 h-4 w-4 shrink-0" />
            <p><strong className="font-bold">Verify your email to place orders.</strong> Check your inbox for the code, or resend it.</p>
          </div>
          <ResendVerificationButton compact />
        </div>
      )}

      {/* Header */}
      <div className="flex flex-col gap-4 lg:flex-row lg:items-end lg:justify-between">
        <div>
          <p className="flex flex-wrap items-center gap-2 text-[11px] font-bold uppercase tracking-[0.16em] text-muted">
            <span className="flex h-5 w-5 items-center justify-center rounded-md border border-line bg-elevated"><Activity className="h-3 w-3 text-brand" /></span>
            Customer workspace <span className="text-muted/50">/</span> <span className="text-ink">System Overview</span>
            <Badge variant={viewer.status === 'ACTIVE' ? 'success' : 'warning'}>Account: {accountStatusLabel}</Badge>
          </p>
          <h1 className="mt-2 font-display text-[28px] font-extrabold tracking-[-0.04em] text-ink sm:text-[34px]">
            Welcome back, {firstName}.
          </h1>
          <p className="mt-1.5 text-sm text-muted">Real-time view of your services, spending and support. Every number comes from your live account.</p>
        </div>
        <div className="flex flex-wrap gap-2">
          <ButtonLink href="/pricing" size="md"><PlusCircle className="h-4 w-4" /> Order new service</ButtonLink>
          <ButtonLink href="/dashboard/tickets/new" size="md" variant="secondary"><LifeBuoy className="h-4 w-4" /> Open ticket</ButtonLink>
        </div>
      </div>

      {/* KPI row — Nexus panel cards */}
      <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        {kpis.map((kpi) => (
          <Link key={kpi.label} href={kpi.href} className="nexus-panel group p-5 transition-transform duration-200 hover:-translate-y-0.5">
            <div className="flex items-center justify-between gap-3">
              <span className={cn('flex h-9 w-9 items-center justify-center rounded-xl border border-line bg-elevated/70', kpi.accent)}>
                <kpi.icon className="h-4 w-4" strokeWidth={2} />
              </span>
              <span
                className={cn(
                  'rounded-full px-2.5 py-1 text-[10px] font-extrabold uppercase tracking-wider',
                  kpi.badgeTone === 'good' && 'bg-brand/15 text-brand',
                  kpi.badgeTone === 'warn' && 'bg-warning/15 text-warning',
                  kpi.badgeTone === 'muted' && 'bg-elevated text-muted'
                )}
              >
                {kpi.badge}
              </span>
            </div>
            <p className="mt-5 text-xs font-semibold text-muted">{kpi.label}</p>
            <p className="mt-1 font-display text-[28px] font-extrabold leading-tight tracking-[-0.04em] text-ink">{kpi.value}</p>
            <p className="mt-1.5 truncate text-[11px] text-muted">{kpi.hint}</p>
          </Link>
        ))}
      </div>

      {/* Chart + resources */}
      <div className="grid gap-4 xl:grid-cols-[1.6fr_1fr]">
        <section className="nexus-panel p-5 sm:p-6">
          <div className="mb-4 flex flex-wrap items-start justify-between gap-3">
            <div>
              <h2 className="font-display text-base font-bold text-ink">Spending Overview</h2>
              <p className="mt-0.5 text-xs text-muted">Verified payments over the last 6 months, in {currency} ({meta.symbol}).</p>
            </div>
            <span className="rounded-full border border-brand/30 bg-brand/10 px-3 py-1 text-[10px] font-extrabold uppercase tracking-wider text-brand">Live from database</span>
          </div>
          <SpendChart data={months} currencySymbol={meta.symbol} />
        </section>

        <section className="nexus-panel p-5 sm:p-6">
          <div className="flex items-start justify-between gap-3">
            <div>
              <h2 className="font-display text-base font-bold text-ink">Service Status</h2>
              <p className="mt-0.5 text-xs text-muted">Your servers by real provisioning state.</p>
            </div>
            <Link href="/dashboard/services" className="text-[11px] font-bold text-brand hover:underline">Manage</Link>
          </div>
          <div className="mt-5 space-y-4">
            {[
              { label: 'Active services', value: active, color: '#37e08a', hint: 'Running and provisioned' },
              { label: 'Pending setup', value: pending, color: '#f5c451', hint: 'Provisioning or awaiting delivery' },
              { label: 'Suspended / expired', value: suspended, color: '#f87171', hint: 'Renew or contact support' },
            ].map((row) => {
              const percent = Math.round((row.value / statusTotal) * 100);
              const circumference = 2 * Math.PI * 22;
              return (
                <div key={row.label} className="flex items-center gap-4">
                  <span className="relative flex h-14 w-14 shrink-0 items-center justify-center">
                    <svg viewBox="0 0 54 54" className="h-14 w-14 -rotate-90">
                      <circle cx="27" cy="27" r="22" fill="none" stroke="rgb(var(--line))" strokeWidth="4.5" />
                      <circle
                        cx="27"
                        cy="27"
                        r="22"
                        fill="none"
                        stroke={row.color}
                        strokeWidth="4.5"
                        strokeLinecap="round"
                        strokeDasharray={circumference}
                        strokeDashoffset={circumference - (percent / 100) * circumference}
                      />
                    </svg>
                    <span className="absolute text-[11px] font-extrabold text-ink">{percent}%</span>
                  </span>
                  <div className="min-w-0 flex-1">
                    <p className="text-sm font-bold text-ink">{row.label}</p>
                    <p className="truncate text-[11px] text-muted">{row.hint}</p>
                  </div>
                  <span className="font-display text-xl font-extrabold text-ink">{row.value}</span>
                </div>
              );
            })}
          </div>
          <div className="mt-5 flex items-center justify-between gap-3 rounded-xl border border-line bg-elevated/40 px-3.5 py-3 text-[11px]">
            <span className="text-muted">Email verification</span>
            {viewer.emailVerifiedAt ? (
              <span className="inline-flex items-center gap-1 font-bold text-brand"><CheckCircle2 className="h-3.5 w-3.5" /> Verified</span>
            ) : (
              <span className="inline-flex items-center gap-1 font-bold text-warning"><MailWarning className="h-3.5 w-3.5" /> Not verified</span>
            )}
          </div>
        </section>
      </div>

      {/* Services + notifications */}
      <div className="grid gap-4 xl:grid-cols-[1.6fr_1fr]">
        <section className="nexus-panel overflow-hidden">
          <div className="flex items-center justify-between gap-3 border-b border-line px-5 py-4 sm:px-6">
            <div>
              <h2 className="font-display text-base font-bold text-ink">Your services</h2>
              <p className="mt-0.5 text-xs text-muted">Most recent servers with live status and renewal dates.</p>
            </div>
            <Link href="/dashboard/services" className="inline-flex items-center gap-1 text-xs font-bold text-brand hover:underline">Manage all <ArrowRight className="h-3.5 w-3.5" /></Link>
          </div>
          {services.length === 0 ? (
            <EmptyState compact icon={Server} title="No services yet" description="When you order a VPS, RDP or game server it appears here with status, expiry and quick actions." action={<ButtonLink href="/pricing" size="md">Browse plans <ArrowRight className="h-4 w-4" /></ButtonLink>} />
          ) : (
            <div className="grid gap-3 p-4 sm:grid-cols-2 sm:p-5">
              {services.slice(0, 4).map((service) => (
                <Link key={service.id} href={`/dashboard/services/${service.id}`} className="group rounded-2xl border border-line bg-elevated/30 p-4 transition hover:border-brand/40 hover:bg-elevated/60">
                  <div className="flex items-start justify-between gap-3">
                    <span className="flex h-10 w-10 items-center justify-center rounded-xl border border-line bg-card text-brand">
                      <CategoryIcon category={service.type} className="h-[18px] w-[18px]" />
                    </span>
                    <StatusBadge status={service.status} label={SERVICE_STATUS_LABELS[service.status] ?? titleCase(service.status)} />
                  </div>
                  <p className="mt-3 truncate text-sm font-bold text-ink">{service.name}</p>
                  <p className="mt-0.5 truncate text-[11px] text-muted">
                    {service.location ?? 'Location pending'} · {service.operatingSystem ?? 'OS pending'}
                  </p>
                  <div className="mt-3 flex items-center justify-between border-t border-line pt-3 text-[11px] text-muted">
                    <span>{service.nextDueAt ? `Renews ${formatDate(service.nextDueAt)}` : `Created ${relativeTime(service.createdAt)}`}</span>
                    <ArrowUpRight className="h-3.5 w-3.5 transition group-hover:text-brand" />
                  </div>
                </Link>
              ))}
            </div>
          )}
        </section>

        <div className="space-y-4">
          <section className="nexus-panel p-5">
            <div className="flex items-center justify-between gap-3">
              <h2 className="flex items-center gap-2 font-display text-base font-bold text-ink"><Bell className="h-4 w-4 text-brand" /> Notifications</h2>
              <Link href="/dashboard/notifications" className="text-[11px] font-bold text-brand hover:underline">{unreadNotifications > 0 ? `${unreadNotifications} unread` : 'View all'}</Link>
            </div>
            {notifications.length === 0 ? (
              <p className="mt-4 rounded-xl border border-dashed border-line px-4 py-6 text-center text-xs text-muted">No notifications yet. Payment and service updates appear here.</p>
            ) : (
              <ul className="mt-3 divide-y divide-line">
                {notifications.map((item) => (
                  <li key={item.id} className="py-2.5">
                    <div className="flex items-start gap-2">
                      {!item.readAt && <span className="mt-1.5 h-1.5 w-1.5 shrink-0 rounded-full bg-brand" />}
                      <div className="min-w-0">
                        <p className={cn('truncate text-xs', item.readAt ? 'text-muted' : 'font-bold text-ink')}>{item.title}</p>
                        <p className="mt-0.5 line-clamp-2 text-[11px] leading-relaxed text-muted">{item.body}</p>
                        <p className="mt-0.5 text-[10px] text-muted/70">{relativeTime(item.createdAt)}</p>
                      </div>
                    </div>
                  </li>
                ))}
              </ul>
            )}
          </section>

          <section className="nexus-panel p-5">
            <div className="flex items-center justify-between gap-3">
              <h2 className="font-display text-base font-bold text-ink">Get set up</h2>
              <span className="font-display text-xs font-extrabold text-brand">{completed}/{checklist.length}</span>
            </div>
            <div className="mt-3 h-1.5 overflow-hidden rounded-full bg-elevated">
              <div className="h-full rounded-full bg-brand transition-all duration-700" style={{ width: `${(completed / checklist.length) * 100}%` }} />
            </div>
            <ul className="mt-3.5 space-y-2">
              {checklist.map((item) => (
                <li key={item.label}>
                  <Link href={item.href} className="group flex items-center gap-2.5 text-xs">
                    {item.done ? <CheckCircle2 className="h-3.5 w-3.5 shrink-0 text-brand" /> : <Circle className="h-3.5 w-3.5 shrink-0 text-muted/50" />}
                    <span className={cn('flex-1', item.done ? 'text-muted line-through decoration-line' : 'font-semibold text-ink group-hover:text-brand')}>{item.label}</span>
                    <ArrowRight className="h-3 w-3 text-muted/40 transition group-hover:translate-x-0.5 group-hover:text-brand" />
                  </Link>
                </li>
              ))}
            </ul>
          </section>
        </div>
      </div>

      {/* Recent orders + transactions */}
      <div className="grid gap-4 xl:grid-cols-2">
        <section className="nexus-panel overflow-hidden">
          <div className="flex items-center justify-between gap-3 border-b border-line px-5 py-4 sm:px-6">
            <div>
              <h2 className="font-display text-base font-bold text-ink">Recent orders</h2>
              <p className="mt-0.5 text-xs text-muted">Newest purchases and their payment state.</p>
            </div>
            <Link href="/dashboard/orders" className="inline-flex items-center gap-1 text-xs font-bold text-brand hover:underline">My orders <ArrowRight className="h-3.5 w-3.5" /></Link>
          </div>
          {orders.length === 0 ? (
            <EmptyState compact icon={ShoppingBag} title="No orders yet" description="Pick a plan, configure it and pay in your preferred currency." action={<ButtonLink href="/pricing" size="sm">Browse plans</ButtonLink>} />
          ) : (
            <div className="divide-y divide-line">
              {orders.map((order) => (
                <div key={order.id} className="flex flex-wrap items-center gap-x-3 gap-y-2 px-5 py-3.5 sm:px-6">
                  <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-xl border border-line bg-elevated text-brand"><ReceiptText className="h-3.5 w-3.5" /></span>
                  <div className="min-w-0 flex-1">
                    <p className="truncate text-sm font-bold text-ink">{order.items.map((item) => item.productName).join(', ') || 'Order'}</p>
                    <p className="mt-0.5 font-mono text-[10px] text-muted">{order.orderNumber} · {relativeTime(order.createdAt)}</p>
                  </div>
                  <StatusBadge status={order.status} label={ORDER_STATUS_LABELS[order.status] ?? titleCase(order.status)} />
                  <div className="w-20 text-right text-sm font-bold text-ink">{formatMoney(Number(order.total), order.currency as CurrencyCode)}</div>
                </div>
              ))}
            </div>
          )}
        </section>

        <section className="nexus-panel overflow-hidden">
          <div className="flex items-center justify-between gap-3 border-b border-line px-5 py-4 sm:px-6">
            <div>
              <h2 className="font-display text-base font-bold text-ink">Recent transactions</h2>
              <p className="mt-0.5 text-xs text-muted">Payments, top-ups and wallet activity.</p>
            </div>
            <Link href="/dashboard/transactions" className="inline-flex items-center gap-1 text-xs font-bold text-brand hover:underline">All <ArrowRight className="h-3.5 w-3.5" /></Link>
          </div>
          {payments.length === 0 ? (
            <EmptyState compact icon={ReceiptText} title="No transactions yet" description="Verified payments appear here with their provider reference and settlement currency." />
          ) : (
            <div className="divide-y divide-line">
              {payments.map((payment) => (
                <div key={payment.id} className="flex items-center gap-3 px-5 py-3.5 sm:px-6">
                  <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-brand-soft text-brand">
                    {payment.gateway === 'wallet' ? <Wallet className="h-3.5 w-3.5" /> : payment.gateway === 'famgateway' ? <CreditCard className="h-3.5 w-3.5" /> : <ReceiptText className="h-3.5 w-3.5" />}
                  </span>
                  <div className="min-w-0 flex-1">
                    <p className="truncate text-sm font-bold text-ink">{payment.gateway === 'famgateway' ? 'UPI via FamGateway' : payment.gateway === 'nowpayments' ? 'Crypto via NOWPayments' : 'Wallet payment'}</p>
                    <p className="mt-0.5 truncate font-mono text-[10px] text-muted">{payment.order.orderNumber} · {relativeTime(payment.createdAt)}</p>
                  </div>
                  <div className="text-right">
                    <p className="text-sm font-bold text-ink">{formatMoney(Number(payment.amount), payment.currency as CurrencyCode)}</p>
                    <p className="mt-0.5 text-[10px] text-muted">settled {formatMoney(Number(payment.settlementAmount), payment.settlementCurrency as CurrencyCode)}</p>
                  </div>
                  <StatusBadge status={payment.status} />
                </div>
              ))}
            </div>
          )}
        </section>
      </div>

      {/* Support + quick links */}
      <div className="grid gap-4 xl:grid-cols-[1.6fr_1fr]">
        <section className="nexus-panel overflow-hidden">
          <div className="flex items-center justify-between gap-3 border-b border-line px-5 py-4 sm:px-6">
            <div>
              <h2 className="font-display text-base font-bold text-ink">Support tickets</h2>
              <p className="mt-0.5 text-xs text-muted">{openTickets > 0 ? `${openTickets} open or awaiting reply` : 'No open tickets'}</p>
            </div>
            <Link href="/dashboard/tickets" className="inline-flex items-center gap-1 text-xs font-bold text-brand hover:underline">All tickets <ArrowRight className="h-3.5 w-3.5" /></Link>
          </div>
          {tickets.length === 0 ? (
            <EmptyState compact icon={Ticket} title="No support tickets" description="Need help with a server, invoice or migration? Open a ticket and our team will reply." action={<ButtonLink href="/dashboard/tickets/new" variant="secondary" size="sm">Open a ticket</ButtonLink>} />
          ) : (
            <div className="divide-y divide-line">
              {tickets.map((ticket) => (
                <Link key={ticket.id} href={`/dashboard/tickets/${ticket.id}`} className="flex items-center gap-3 px-5 py-3.5 transition hover:bg-elevated/50 sm:px-6">
                  <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg border border-line bg-elevated text-muted"><LifeBuoy className="h-3.5 w-3.5" /></span>
                  <div className="min-w-0 flex-1">
                    <p className="truncate text-sm font-bold text-ink">{ticket.subject}</p>
                    <p className="mt-0.5 font-mono text-[10px] text-muted">{ticket.ticketNumber} · {relativeTime(ticket.updatedAt)}</p>
                  </div>
                  <StatusBadge status={ticket.status} />
                </Link>
              ))}
            </div>
          )}
        </section>

        <section className="nexus-panel p-5">
          <h2 className="font-display text-base font-bold text-ink">Quick actions</h2>
          <div className="mt-3.5 grid gap-2">
            {[
              { href: '/dashboard/wallet', label: 'Add wallet funds', icon: Wallet },
              { href: '/dashboard/invoices', label: 'Review open invoices', icon: FileText },
              { href: '/dashboard/profile', label: 'Update profile details', icon: ShieldCheck },
              { href: '/dashboard/affiliates', label: 'Referrals & commissions', icon: ArrowUpRight },
            ].map((action) => (
              <Link key={action.href} href={action.href} className="flex items-center gap-3 rounded-xl border border-line bg-elevated/30 px-3.5 py-2.5 text-xs font-bold text-ink transition hover:border-brand/40 hover:bg-elevated/70">
                <action.icon className="h-4 w-4 text-brand" /> {action.label}
                <ArrowRight className="ml-auto h-3.5 w-3.5 text-muted" />
              </Link>
            ))}
          </div>
        </section>
      </div>
    </div>
  );
}
