import Link from 'next/link';
import { redirect } from 'next/navigation';
import type { Metadata } from 'next';
import { ArrowRight, CalendarClock, RefreshCw, Wallet } from 'lucide-react';
import { Stagger } from '@/components/motion';
import { RenewButton } from '@/components/service-actions';
import { Badge, ButtonLink, EmptyState, PageHeader, StatusBadge } from '@/components/ui';
import { getViewer } from '@/lib/auth';
import { BILLING_CYCLES, type BillingCycleCode, type CurrencyCode } from '@/lib/constants';
import { getEffectiveRates } from '@/lib/currency';
import { formatDate, formatMoney, roundMoney, titleCase } from '@/lib/format';
import { prisma } from '@/lib/prisma';
import { cn } from '@/lib/utils';

export const dynamic = 'force-dynamic';
export const metadata: Metadata = { title: 'Renewals' };

export default async function RenewalsPage() {
  const viewer = await getViewer();
  if (!viewer) redirect('/login?next=/dashboard/renewals');
  const [services, wallet, ratesResult] = await Promise.all([
    prisma.hostingService.findMany({ where: { userId: viewer.id, archivedAt: null, nextDueAt: { not: null }, status: { notIn: ['CANCELLED', 'TERMINATED'] } }, orderBy: { nextDueAt: 'asc' } }),
    prisma.wallet.findUnique({ where: { userId: viewer.id } }),
    getEffectiveRates(),
  ]);
  const currency = viewer.currency as CurrencyCode;
  const rate = ratesResult.rates[currency] || 1;
  const walletUsd = Number(wallet?.balanceUsd ?? 0);
  const now = new Date();
  const upcoming = services.filter((service) => service.nextDueAt && service.nextDueAt >= now);
  const overdue = services.filter((service) => service.nextDueAt && service.nextDueAt < now);
  const owedUsd = services.reduce((sum, service) => {
    const config = (service.configuration ?? {}) as Record<string, unknown>;
    return sum + (Number(config.renewalBaseUsd ?? 0) || 0);
  }, 0);

  return (
    <div>
      <PageHeader
        title="Renewals"
        description="See what renews next and pay instantly from your USD wallet. Renewing extends the due date by one billing cycle; suspended Pterodactyl servers are unsuspended automatically after payment."
        actions={<ButtonLink href="/dashboard/wallet" size="md" variant="secondary"><Wallet className="h-4 w-4" /> Add funds</ButtonLink>}
      />

      <div className="mb-6 grid gap-4 sm:grid-cols-3">
        <div className="card-base p-5"><p className="text-[10px] font-bold uppercase tracking-wider text-muted">Wallet available</p><p className="mt-1 font-display text-2xl font-extrabold tracking-tight text-ink">{formatMoney(walletUsd, 'USD')}</p><p className="mt-1 text-[11px] text-muted">≈ {formatMoney(roundMoney(walletUsd * rate), currency)}</p></div>
        <div className="card-base p-5"><p className="text-[10px] font-bold uppercase tracking-wider text-muted">Renewals due next 30 days</p><p className="mt-1 font-display text-2xl font-extrabold tracking-tight text-ink">{services.filter((service) => service.nextDueAt && service.nextDueAt >= now && service.nextDueAt.getTime() - now.getTime() <= 30 * 86400000).length}</p><p className="mt-1 text-[11px] text-muted">Extensions happen one cycle at a time</p></div>
        <div className="card-base p-5"><p className="text-[10px] font-bold uppercase tracking-wider text-muted">Next cycle value</p><p className="mt-1 font-display text-2xl font-extrabold tracking-tight text-ink">{formatMoney(roundMoney(owedUsd * rate), currency)}</p><p className="mt-1 text-[11px] text-muted">USD base: {formatMoney(owedUsd, 'USD')}</p></div>
      </div>

      {overdue.length > 0 && (
        <div className="mb-6">
          <h2 className="mb-3 flex items-center gap-2 font-display text-base font-bold text-danger"><CalendarClock className="h-4 w-4" /> Due or overdue ({overdue.length})</h2>
          <div className="space-y-3">
            {overdue.map((service) => {
              const config = (service.configuration ?? {}) as Record<string, unknown>;
              const renewalUsd = Number(config.renewalBaseUsd ?? 0);
              const shortfall = Math.max(0, renewalUsd - walletUsd);
              return (
                <div key={service.id} className="card-base flex flex-wrap items-center gap-4 border-danger/30 p-4 sm:p-5">
                  <div className="min-w-0 flex-1">
                    <Link href={`/dashboard/services/${service.id}`} className="text-sm font-bold text-ink hover:text-brand">{service.name}</Link>
                    <p className="mt-1 text-xs text-muted">Expired {formatDate(service.nextDueAt!)} · {BILLING_CYCLES[service.billingCycle as BillingCycleCode]?.label ?? titleCase(service.billingCycle)} · <span className="font-semibold text-ink">{formatMoney(roundMoney(renewalUsd * rate), currency)}</span> <span className="text-[10px]">({formatMoney(renewalUsd, 'USD')})</span></p>
                    {shortfall > 0 && <p className="mt-1 text-[11px] font-semibold text-danger">Wallet is short by {formatMoney(shortfall, 'USD')}. Add funds to renew instantly.</p>}
                  </div>
                  <StatusBadge status={service.status} />
                  {shortfall > 0 ? <ButtonLink href="/dashboard/wallet" size="sm">Add funds</ButtonLink> : <RenewButton serviceId={service.id} size="sm" variant="primary" label="Renew now" />}
                </div>
              );
            })}
          </div>
        </div>
      )}

      <h2 className="mb-3 font-display text-base font-bold text-ink">Upcoming renewals</h2>
      {upcoming.length === 0 && overdue.length === 0 ? (
        <div className="card-base"><EmptyState icon={RefreshCw} title="No renewals scheduled" description="Once a service is active, its renewal date and amount appear here. You can renew early at any time from the service page." action={<ButtonLink href="/pricing" size="md">Order a service <ArrowRight className="h-4 w-4" /></ButtonLink>} /></div>
      ) : upcoming.length === 0 ? (
        <p className="rounded-2xl border border-line bg-card px-5 py-6 text-sm text-muted">No upcoming renewals. Renew the overdue services above to restore them.</p>
      ) : (
        <Stagger className="space-y-3" gap={55}>
          {upcoming.map((service) => {
            const config = (service.configuration ?? {}) as Record<string, unknown>;
            const renewalUsd = Number(config.renewalBaseUsd ?? 0);
            const daysLeft = Math.ceil(((service.nextDueAt?.getTime() ?? 0) - now.getTime()) / 86400000);
            const shortfall = Math.max(0, renewalUsd - walletUsd);
            const canRenew = !service.cancellationRequestedAt;
            return (
              <div key={service.id} data-stagger className="card-base flex flex-wrap items-center gap-4 p-4 sm:p-5">
                <span className={cn('flex h-11 w-11 shrink-0 items-center justify-center rounded-xl border', daysLeft <= 7 ? 'border-warning/30 bg-warning/10 text-warning' : 'border-line bg-elevated text-brand')}><CalendarClock className="h-5 w-5" /></span>
                <div className="min-w-0 flex-1">
                  <div className="flex flex-wrap items-center gap-2">
                    <Link href={`/dashboard/services/${service.id}`} className="text-sm font-bold text-ink hover:text-brand">{service.name}</Link>
                    {daysLeft <= 7 ? <Badge variant="warning">Due in {daysLeft} day{daysLeft === 1 ? '' : 's'}</Badge> : <Badge variant="outline">In {daysLeft} days</Badge>}
                    {service.cancellationRequestedAt && <Badge variant="warning">Cancellation requested</Badge>}
                  </div>
                  <p className="mt-1 text-xs text-muted">Renews {formatDate(service.nextDueAt!)} · {BILLING_CYCLES[service.billingCycle as BillingCycleCode]?.label ?? titleCase(service.billingCycle)} · <span className="font-semibold text-ink">{formatMoney(roundMoney(renewalUsd * rate), currency)}</span> <span className="text-[10px]">({formatMoney(renewalUsd, 'USD')})</span></p>
                  {canRenew && shortfall > 0 && <p className="mt-1 text-[11px] font-semibold text-warning">Wallet is short by {formatMoney(shortfall, 'USD')}.</p>}
                </div>
                {canRenew && (shortfall > 0 ? <ButtonLink href="/dashboard/wallet" size="sm" variant="secondary">Add funds</ButtonLink> : <RenewButton serviceId={service.id} size="sm" variant="secondary" label="Renew early" />)}
              </div>
            );
          })}
        </Stagger>
      )}

      <p className="mt-6 text-xs leading-relaxed text-muted">Renewal reminders are recorded in the Renewal table. Automated suspension of overdue services only runs when the scheduled renewal job is enabled in production (see Cron configuration).</p>
    </div>
  );
}
