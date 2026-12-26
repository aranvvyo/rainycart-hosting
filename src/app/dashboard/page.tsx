import Link from 'next/link';
import { redirect } from 'next/navigation';
import type { Metadata } from 'next';
import {
  AlertCircle,
  ArrowRight,
  ArrowUpRight,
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
import { CountUp, Stagger } from '@/components/motion';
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
  const [services, invoices, wallet, monthlySpend, payments, orders, tickets, ratesResult] = await Promise.all([
    prisma.hostingService.findMany({ where: { userId: viewer.id }, orderBy: { createdAt: 'desc' } }),
    prisma.invoice.findMany({ where: { userId: viewer.id, status: { in: ['OPEN', 'OVERDUE'] } } }),
    prisma.wallet.findUnique({ where: { userId: viewer.id } }),
    prisma.payment.aggregate({ where: { userId: viewer.id, status: 'SUCCESS', verifiedAt: { gte: monthStart } }, _sum: { baseCurrencyAmount: true } }),
    prisma.payment.findMany({ where: { userId: viewer.id }, orderBy: { createdAt: 'desc' }, take: 5, include: { order: { select: { orderNumber: true } } } }),
    prisma.order.findMany({ where: { userId: viewer.id }, orderBy: { createdAt: 'desc' }, take: 5, include: { items: { select: { productName: true } }, payments: { where: { status: 'SUCCESS' }, take: 1 } } }),
    prisma.supportTicket.findMany({ where: { userId: viewer.id }, orderBy: { updatedAt: 'desc' }, take: 4 }),
    getEffectiveRates(),
  ]);

  const currency = viewer.currency as CurrencyCode;
  const rate = ratesResult.rates[currency] || 1;
  const meta = CURRENCIES[currency];
  const money = (usd: number, decimals = 2) => formatMoney(roundMoney(usd * rate), currency, { decimals });

  const active = services.filter((s) => s.status === 'ACTIVE').length;
  const pending = services.filter((s) => ['PENDING', 'PROVISIONING', 'REINSTALLING'].includes(s.status)).length;
  const suspended = services.filter((s) => s.status === 'SUSPENDED' || s.status === 'EXPIRED').length;
  const outstandingUsd = invoices.reduce((sum, invoice) => sum + Number(invoice.baseTotalUsd), 0);
  const walletUsd = Number(wallet?.balanceUsd ?? 0);
  const spendUsd = Number(monthlySpend._sum.baseCurrencyAmount ?? 0);
  const openTickets = tickets.filter((t) => t.status !== 'CLOSED').length;
  const firstName = viewer.name.split(' ')[0];
  const hour = now.getUTCHours();
  const greeting = hour < 12 ? 'Good morning' : hour < 17 ? 'Good afternoon' : 'Good evening';

  const stats = [
    { label: 'Active services', value: String(active), count: active, sub: `${services.length} total service${services.length === 1 ? '' : 's'}`, icon: Server, href: '/dashboard/services', tone: 'brand' as const },
    { label: 'Pending services', value: String(pending), count: pending, sub: pending > 0 ? 'Setup or provisioning in progress' : 'Nothing waiting', icon: ShoppingBag, href: '/dashboard/services', tone: 'info' as const },
    { label: 'Suspended / expired', value: String(suspended), count: suspended, sub: suspended > 0 ? 'Renew to restore service' : 'All clear', icon: AlertCircle, href: '/dashboard/renewals', tone: suspended > 0 ? ('danger' as const) : ('neutral' as const) },
    { label: 'Outstanding invoices', count: undefined, value: money(outstandingUsd), sub: `${invoices.length} unpaid invoice${invoices.length === 1 ? '' : 's'}`, icon: FileText, href: '/dashboard/invoices', tone: invoices.length > 0 ? ('warning' as const) : ('neutral' as const) },
    { label: 'Wallet balance', count: undefined, value: money(walletUsd), sub: 'Held in USD · used for instant payments', icon: Wallet, href: '/dashboard/wallet', tone: 'brand' as const },
    { label: 'Monthly spending', count: undefined, value: money(spendUsd), sub: `Paid since ${formatDate(monthStart, { day: 'numeric', month: 'short' })}`, icon: CreditCard, href: '/dashboard/transactions', tone: 'neutral' as const },
  ];

  const checklist = [
    { done: true, label: 'Create your Swappy account', href: '/dashboard/profile' },
    { done: Boolean(viewer.emailVerifiedAt), label: 'Verify your email address', href: '/dashboard/profile' },
    { done: services.length > 0, label: 'Order your first service', href: '/pricing' },
    { done: Boolean(viewer.twoFactorEnabled), label: 'Protect your account with 2FA', href: '/dashboard/security' },
    { done: Boolean(viewer.phone), label: 'Add contact details for billing', href: '/dashboard/profile' },
  ];
  const completed = checklist.filter((item) => item.done).length;

  return (
    <div>
      {!viewer.emailVerifiedAt && (
        <div className="mb-6 flex flex-col gap-3 rounded-2xl border border-warning/30 bg-warning/10 px-4 py-3.5 text-sm text-warning sm:flex-row sm:items-center sm:justify-between">
          <div className="flex items-start gap-2.5">
            <MailWarning className="mt-0.5 h-4 w-4 shrink-0" />
            <p><strong className="font-bold">Verify your email to place orders.</strong> Check your inbox for the verification link, or resend it.</p>
          </div>
          <ResendVerificationButton compact />
        </div>
      )}

      <div className="mb-7 flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <div className="eyebrow mb-2"><span className="eyebrow-dot" /> {greeting}</div>
          <h1 className="font-display text-2xl font-extrabold tracking-[-0.035em] text-ink sm:text-[32px]">Welcome back, {firstName}.</h1>
          <p className="mt-2 max-w-xl text-sm leading-relaxed text-muted">Here is what is happening across your services, billing and support.</p>
        </div>
        <div className="flex flex-wrap gap-2">
          <ButtonLink href="/pricing" size="md"><PlusCircle className="h-4 w-4" /> Order new service</ButtonLink>
          <ButtonLink href="/dashboard/tickets/new" size="md" variant="secondary"><LifeBuoy className="h-4 w-4" /> Open ticket</ButtonLink>
        </div>
      </div>

      <Stagger className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3" gap={65}>
        {stats.map((stat) => {
          const tones = {
            brand: 'border-brand/25 bg-brand-soft text-brand',
            info: 'border-info/25 bg-info/10 text-info',
            warning: 'border-warning/25 bg-warning/10 text-warning',
            danger: 'border-danger/25 bg-danger/10 text-danger',
            neutral: 'border-line bg-elevated text-muted',
          };
          return (
            <Link key={stat.label} href={stat.href} data-stagger className="group card-base p-5 transition-all duration-300 hover:-translate-y-0.5 hover:border-brand/35 hover:shadow-lift">
              <div className="flex items-start justify-between gap-3">
                <span className={cn('flex h-10 w-10 items-center justify-center rounded-xl border', tones[stat.tone])}>
                  <stat.icon className="h-[18px] w-[18px]" strokeWidth={1.9} />
                </span>
                <ArrowUpRight className="h-4 w-4 text-muted/50 transition-all group-hover:-translate-y-0.5 group-hover:translate-x-0.5 group-hover:text-brand" />
              </div>
              <div className="mt-4 font-display text-[28px] font-extrabold tracking-[-0.04em] text-ink">{stat.count !== undefined ? <CountUp value={stat.count} /> : stat.value}</div>
              <div className="mt-0.5 text-sm font-bold text-ink/90">{stat.label}</div>
              <div className="mt-1 text-xs text-muted">{stat.sub}</div>
            </Link>
          );
        })}
      </Stagger>

      <div className="mt-6 grid gap-6 xl:grid-cols-[1.2fr_0.8fr]">
        <div className="space-y-6">
          {/* Recent orders */}
          <section className="card-base overflow-hidden">
            <div className="flex items-center justify-between gap-3 border-b border-line px-5 py-4 sm:px-6">
              <div>
                <h2 className="font-display text-base font-bold text-ink">Recent orders</h2>
                <p className="mt-0.5 text-xs text-muted">Newest purchases and their payment state.</p>
              </div>
              <Link href="/dashboard/invoices" className="inline-flex items-center gap-1 text-xs font-bold text-brand hover:underline">Invoices <ArrowRight className="h-3.5 w-3.5" /></Link>
            </div>
            {orders.length === 0 ? (
              <EmptyState compact icon={ShoppingBag} title="No orders yet" description="Your first server is a few clicks away. Pick a plan, configure it and pay in your preferred currency." action={<ButtonLink href="/pricing" size="md">Browse plans <ArrowRight className="h-4 w-4" /></ButtonLink>} />
            ) : (
              <div className="divide-y divide-line">
                {orders.map((order) => (
                  <div key={order.id} className="flex flex-wrap items-center gap-x-4 gap-y-2 px-5 py-3.5 sm:px-6">
                    <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl border border-brand/20 bg-brand-soft text-brand">
                      <ReceiptText className="h-4 w-4" />
                    </span>
                    <div className="min-w-0 flex-1">
                      <p className="truncate text-sm font-bold text-ink">{order.items.map((item) => item.productName).join(', ') || 'Order'}</p>
                      <p className="mt-0.5 font-mono text-[11px] text-muted">{order.orderNumber} · {relativeTime(order.createdAt)}</p>
                    </div>
                    <StatusBadge status={order.status} label={ORDER_STATUS_LABELS[order.status] ?? titleCase(order.status)} />
                    <div className="w-24 text-right text-sm font-bold text-ink">{formatMoney(Number(order.total), order.currency as CurrencyCode)}</div>
                    {['PAID', 'PROVISIONING', 'ACTIVE'].includes(order.status) && (
                      <Link href={`/checkout/success?order=${order.id}`} className="inline-flex items-center gap-1 text-xs font-bold text-brand hover:underline">Details <ArrowRight className="h-3.5 w-3.5" /></Link>
                    )}
                  </div>
                ))}
              </div>
            )}
          </section>

          {/* My services snapshot */}
          <section className="card-base overflow-hidden">
            <div className="flex items-center justify-between gap-3 border-b border-line px-5 py-4 sm:px-6">
              <div>
                <h2 className="font-display text-base font-bold text-ink">Your services</h2>
                <p className="mt-0.5 text-xs text-muted">Live status for your most recently created servers.</p>
              </div>
              <Link href="/dashboard/services" className="inline-flex items-center gap-1 text-xs font-bold text-brand hover:underline">Manage all <ArrowRight className="h-3.5 w-3.5" /></Link>
            </div>
            {services.length === 0 ? (
              <EmptyState compact icon={Server} title="No services yet" description="When you order a VPS, RDP or game server it appears here with status, expiry and quick actions." />
            ) : (
              <div className="divide-y divide-line">
                {services.slice(0, 4).map((service) => (
                  <Link key={service.id} href={`/dashboard/services/${service.id}`} className="flex flex-wrap items-center gap-x-4 gap-y-2 px-5 py-3.5 transition hover:bg-elevated/50 sm:px-6">
                    <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl border border-line bg-elevated text-brand">
                      <CategoryIcon category={service.type} className="h-4 w-4" />
                    </span>
                    <div className="min-w-0 flex-1">
                      <p className="truncate text-sm font-bold text-ink">{service.name}</p>
                      <p className="mt-0.5 truncate text-[11px] text-muted">
                        {service.location ?? 'Location pending'} · {service.operatingSystem ?? 'OS pending'}
                        {service.nextDueAt ? ` · renews ${formatDate(service.nextDueAt)}` : ''}
                      </p>
                    </div>
                    <StatusBadge status={service.status} label={SERVICE_STATUS_LABELS[service.status] ?? titleCase(service.status)} />
                    <ArrowRight className="h-4 w-4 text-muted" />
                  </Link>
                ))}
              </div>
            )}
          </section>
        </div>

        <div className="space-y-6">
          {/* Onboarding checklist */}
          <section className="card-base p-5 sm:p-6">
            <div className="flex items-center justify-between gap-3">
              <div>
                <h2 className="font-display text-base font-bold text-ink">Get set up</h2>
                <p className="mt-0.5 text-xs text-muted">{completed} of {checklist.length} steps complete</p>
              </div>
              <span className="flex h-11 w-11 items-center justify-center rounded-full border-4 border-brand/20 font-display text-xs font-extrabold text-brand">
                {Math.round((completed / checklist.length) * 100)}%
              </span>
            </div>
            <div className="mt-4 h-1.5 overflow-hidden rounded-full bg-elevated">
              <div className="h-full rounded-full bg-brand transition-all duration-700" style={{ width: `${(completed / checklist.length) * 100}%` }} />
            </div>
            <ul className="mt-4 space-y-2.5">
              {checklist.map((item) => (
                <li key={item.label}>
                  <Link href={item.href} className="group flex items-center gap-2.5 text-sm">
                    {item.done ? <CheckCircle2 className="h-4 w-4 shrink-0 text-brand" /> : <Circle className="h-4 w-4 shrink-0 text-muted/50" />}
                    <span className={cn('flex-1 transition-colors', item.done ? 'text-muted line-through decoration-line' : 'font-semibold text-ink group-hover:text-brand')}>{item.label}</span>
                    <ArrowRight className="h-3.5 w-3.5 text-muted/40 transition group-hover:translate-x-0.5 group-hover:text-brand" />
                  </Link>
                </li>
              ))}
            </ul>
          </section>

          {/* Recent transactions */}
          <section className="card-base overflow-hidden">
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

          {/* Support tickets */}
          <section className="card-base overflow-hidden">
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
                    <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg border border-line bg-elevated text-muted">
                      {ticket.status === 'ANSWERED' ? <Badge variant="success" className="px-1.5 py-0.5">New</Badge> : <LifeBuoy className="h-3.5 w-3.5" />}
                    </span>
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

          <div className="flex items-start gap-3 rounded-2xl border border-line bg-card p-4 text-xs leading-relaxed text-muted shadow-soft">
            <ShieldCheck className="mt-0.5 h-4 w-4 shrink-0 text-brand" />
            <p>Need a hand? Open a ticket from the dashboard. For account security, enable two-factor authentication in <Link href="/dashboard/security" className="font-bold text-brand hover:underline">Security</Link>.</p>
          </div>
        </div>
      </div>
    </div>
  );
}
