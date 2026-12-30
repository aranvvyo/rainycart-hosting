import Link from 'next/link';
import { redirect } from 'next/navigation';
import type { Metadata } from 'next';
import { ArrowRight, ExternalLink, Gamepad2, LifeBuoy, MapPin, Monitor, PlusCircle, Server, Terminal } from 'lucide-react';
import { CategoryIcon } from '@/components/category-icon';
import { Stagger } from '@/components/motion';
import { CancelServiceButton, CopyField, ReinstallButton, RenewButton } from '@/components/service-actions';
import { SoulixerRequestForm } from '@/components/soulixer/request-form';
import { Badge, ButtonLink, EmptyState, PageHeader, StatusBadge } from '@/components/ui';
import { getViewer } from '@/lib/auth';
import { BILLING_CYCLES, CURRENCIES, SERVICE_STATUS_LABELS, type BillingCycleCode, type CurrencyCode } from '@/lib/constants';
import { getEffectiveRates } from '@/lib/currency';
import { formatDate, formatMoney, mbToGb, roundMoney, titleCase } from '@/lib/format';
import { prisma } from '@/lib/prisma';
import { parsePageParams } from '@/lib/pagination';
import { Pagination } from '@/components/pagination';

export const dynamic = 'force-dynamic';
export const metadata: Metadata = { title: 'My Services' };
export default async function ServicesPage({ searchParams }: { searchParams: Promise<{ page?: string }> }) {
  const viewer = await getViewer();
  if (!viewer) redirect('/login?next=/dashboard/services');
  const { page: pageParam } = await searchParams;
  const { page, limit, skip, totalPages } = parsePageParams({ page: pageParam }, { defaultLimit: 25 });
  const serviceWhere = { userId: viewer.id, archivedAt: null };
  const gameWhere = { userId: viewer.id, status: { in: ['ACTIVE', 'PAUSED'] } };
  const [services, serviceCount, ratesResult, soulixerServices, gameCount] = await Promise.all([
    prisma.hostingService.findMany({ where: serviceWhere, orderBy: { createdAt: 'desc' }, skip, take: limit, include: { pterodactylMapping: true } }),
    prisma.hostingService.count({ where: serviceWhere }),
    getEffectiveRates(),
    prisma.soulixerAssignment.findMany({ where: gameWhere, orderBy: { createdAt: 'desc' }, skip, take: limit }),
    prisma.soulixerAssignment.count({ where: gameWhere }),
  ]);
  const currency = viewer.currency as CurrencyCode;
  const rate = ratesResult.rates[currency] || 1;

  return (
    <div>
      <PageHeader
        title="My Services"
        description="Every server you own, with the actions your provider actually supports. VPS and RDP services are managed manually by our team; game services connect to our game panel."
        actions={<ButtonLink href="/pricing" size="md"><PlusCircle className="h-4 w-4" /> Order new service</ButtonLink>}
      />

      <section id="game-services" className="mb-8 space-y-4" aria-labelledby="gs-services-heading">
        <div className="flex flex-wrap items-end justify-between gap-2">
          <div>
            <h2 id="gs-services-heading" className="font-display text-xl font-bold tracking-tight text-ink">Game services</h2>
            <p className="mt-1 text-sm text-muted">Servers assigned to your account. Open one for the console, files, databases, backups, schedules, network and startup settings.</p>
          </div>
        </div>
        {soulixerServices.length === 0 ? (
          <div className="card-base px-5 py-6 text-sm text-muted">No game service is assigned to your account yet. You can request one below.</div>
        ) : (
          <div className="grid gap-4 md:grid-cols-2">
            {soulixerServices.map((service) => (
              <article key={service.id} className="card-base flex flex-col justify-between gap-3 p-5">
                <div className="flex items-start justify-between gap-3">
                  <div className="flex min-w-0 items-start gap-3">
                    <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl border border-brand/20 bg-brand-soft text-brand"><Terminal className="h-5 w-5" aria-hidden="true" /></span>
                    <div className="min-w-0">
                      <h3 className="truncate font-display text-base font-bold text-ink">{service.name}</h3>
                      <p className="mt-0.5 text-[11px] text-muted">Service #{service.serviceId}{service.product ? ` · ${service.product}` : ''}{service.expiresAt ? ` · expires ${formatDate(service.expiresAt)}` : ''}</p>
                    </div>
                  </div>
                  <Badge variant={service.status === 'ACTIVE' ? 'success' : 'warning'}>{service.status === 'ACTIVE' ? 'Active' : 'Paused'}</Badge>
                </div>
                {service.status === 'PAUSED' ? (
                  <p className="text-xs font-semibold text-warning">This service is paused by an administrator. Contact support for help.</p>
                ) : (
                  <div className="flex flex-wrap gap-2">
                    <Link href={`/dashboard/services/${service.serviceId}`} className="inline-flex h-9 items-center gap-1.5 rounded-lg bg-brand px-3.5 text-xs font-bold text-brand-ink transition hover:bg-brand-strong focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand/50">
                      Manage service <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
                    </Link>
                  </div>
                )}
              </article>
            ))}
          </div>
        )}
        <SoulixerRequestForm />
      </section>

      {services.length === 0 ? (
        <div className="card-base">
          <EmptyState
            icon={Server}
            title="You have not ordered a service yet"
            description="Choose a Linux VPS, Windows RDP desktop, dedicated machine or game server. Configure it your way and pay in your preferred currency."
            action={<ButtonLink href="/pricing" size="lg">Explore plans <ArrowRight className="h-4 w-4" /></ButtonLink>}
          />
        </div>
      ) : (
        <Stagger className="grid gap-5 lg:grid-cols-2" gap={80}>
          {services.map((service) => {
            const config = (service.configuration ?? {}) as Record<string, unknown>;
            const renewalUsd = Number(config.renewalBaseUsd ?? 0) || (service.orderId ? 0 : Number(service.price));
            const renewalDisplay = renewalUsd > 0 ? formatMoney(roundMoney(renewalUsd * rate), currency) : '—';
            const isGame = service.type === 'GAME_SERVER' || service.type === 'MINECRAFT';
            const hasConsole = Boolean(service.pterodactylMapping && service.externalId);
            const canRenew = Boolean(service.nextDueAt) && !['CANCELLED', 'TERMINATED'].includes(service.status) && !service.cancellationRequestedAt;
            const canCancel = !['CANCELLED', 'TERMINATED'].includes(service.status) && !service.cancellationRequestedAt;
            const canUpgrade = !['CANCELLED', 'TERMINATED'].includes(service.status);
            const expired = service.nextDueAt && service.nextDueAt < new Date() && ['ACTIVE', 'SUSPENDED'].includes(service.status);
            return (
              <article key={service.id} data-stagger className="card-base flex flex-col overflow-hidden">
                <div className="flex items-start justify-between gap-3 border-b border-line p-5 sm:p-6">
                  <div className="flex min-w-0 items-start gap-3.5">
                    <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl border border-brand/20 bg-brand-soft text-brand">
                      <CategoryIcon category={service.type} className="h-5 w-5" />
                    </span>
                    <div className="min-w-0">
                      <h2 className="truncate font-display text-lg font-bold tracking-tight text-ink">{service.name}</h2>
                      <p className="mt-0.5 text-xs text-muted">
                        {isGame ? 'Game server' : 'Managed infrastructure'} · {BILLING_CYCLES[service.billingCycle as BillingCycleCode]?.label ?? service.billingCycle}
                      </p>
                    </div>
                  </div>
                  <div className="flex shrink-0 flex-col items-end gap-1.5">
                    <StatusBadge status={service.status} label={SERVICE_STATUS_LABELS[service.status] ?? titleCase(service.status)} />
                    {service.cancellationRequestedAt && <Badge variant="warning">Cancellation requested</Badge>}
                    {expired && <Badge variant="danger">Renewal overdue</Badge>}
                  </div>
                </div>

                <div className="flex-1 space-y-4 p-5 sm:p-6">
                  <div className="grid grid-cols-2 gap-2.5 text-xs sm:grid-cols-4">
                    <Spec label="CPU" value={`${Number(service.cpuCores)} vCPU`} />
                    <Spec label="RAM" value={`${mbToGb(service.memoryMb)} GB`} />
                    <Spec label="Storage" value={`${mbToGb(service.diskMb)} GB`} />
                    <Spec label="Bandwidth" value={`${service.bandwidthTb} TB`} />
                  </div>

                  <dl className="grid gap-x-5 gap-y-2.5 text-xs sm:grid-cols-2">
                    <Row label="Location" value={service.location ?? 'Pending assignment'} icon={<MapPin className="h-3.5 w-3.5" />} />
                    <Row label={isGame ? 'Game / software' : 'Operating system'} value={service.operatingSystem ?? 'Pending assignment'} icon={isGame ? <Gamepad2 className="h-3.5 w-3.5" /> : <Monitor className="h-3.5 w-3.5" />} />
                    <Row
                      label="IP address"
                      value={
                        service.ipAddress && ['ACTIVE', 'SUSPENDED'].includes(service.status) ? (
                          <CopyField value={service.ipAddress} label="IP address" />
                        ) : (
                          'Assigned after setup'
                        )
                      }
                      icon={<Server className="h-3.5 w-3.5" />}
                    />
                    <Row label="Expiry date" value={service.nextDueAt ? formatDate(service.nextDueAt) : 'Starts after setup'} icon={<ArrowRight className="h-3.5 w-3.5" />} />
                  </dl>

                  <div className="flex items-center justify-between gap-3 rounded-xl border border-line bg-elevated/50 px-3.5 py-3">
                    <div>
                      <p className="text-[10px] font-bold uppercase tracking-wider text-muted">Renewal amount</p>
                      <p className="mt-0.5 text-sm font-bold text-ink">{renewalDisplay} <span className="text-[11px] font-normal text-muted">/ {BILLING_CYCLES[service.billingCycle as BillingCycleCode]?.label.toLowerCase()}</span></p>
                      <p className="mt-0.5 text-[10px] text-muted">Stored in USD ({formatMoney(renewalUsd, 'USD')}); shown in {currency}.</p>
                    </div>
                    {canRenew && (
                      <div className="text-right">
                        <RenewButton serviceId={service.id} size="sm" variant={['SUSPENDED', 'EXPIRED'].includes(service.status) || expired ? 'primary' : 'secondary'} label={['SUSPENDED', 'EXPIRED'].includes(service.status) || expired ? 'Renew now' : 'Renew'} />
                      </div>
                    )}
                  </div>
                </div>

                <div className="flex flex-wrap items-center gap-2 border-t border-line bg-elevated/25 px-5 py-4 sm:px-6">
                  <Link href={`/dashboard/services/${service.id}`} className="inline-flex h-8 items-center gap-1.5 rounded-lg bg-brand px-3 text-xs font-bold text-brand-ink transition hover:bg-brand-strong active:scale-95">
                    Manage <ArrowRight className="h-3.5 w-3.5" />
                  </Link>
                  <Link href={`/dashboard/services/${service.id}#overview`} className="inline-flex h-8 items-center gap-1.5 rounded-lg border border-line bg-card px-3 text-xs font-bold text-ink transition hover:border-brand/40">
                    View details
                  </Link>
                  {hasConsole && (
                    <Link href={`/dashboard/services/${service.id}#console`} className="inline-flex h-8 items-center gap-1.5 rounded-lg border border-line bg-card px-3 text-xs font-bold text-ink transition hover:border-brand/40">
                      <Terminal className="h-3.5 w-3.5 text-brand" /> Open console
                    </Link>
                  )}
                  {hasConsole && <ReinstallButton serviceId={service.id} />}
                  {canUpgrade && (
                    <Link href={`/dashboard/tickets/new?service=${service.id}&subject=${encodeURIComponent(`Upgrade request — ${service.name}`)}&department=Sales`} className="inline-flex h-8 items-center gap-1.5 rounded-lg border border-line bg-card px-3 text-xs font-bold text-ink transition hover:border-brand/40">
                      <ExternalLink className="h-3.5 w-3.5 text-brand" /> Upgrade
                    </Link>
                  )}
                  {canCancel && <CancelServiceButton serviceId={service.id} />}
                  {!hasConsole && (
                    <span className="ml-auto hidden items-center gap-1.5 text-[11px] text-muted sm:inline-flex">
                      <LifeBuoy className="h-3.5 w-3.5" /> Reinstall and console are available on managed game servers.
                    </span>
                  )}
                </div>
              </article>
            );
          })}
        </Stagger>
      )}

      <Pagination page={page} pages={Math.max(totalPages(serviceCount), totalPages(gameCount))} basePath="/dashboard/services" />
      {services.length > 0 && (
        <p className="mt-6 text-xs leading-relaxed text-muted">
          Actions are shown only when supported. Need a manual reinstall, OS change or upgrade for a VPS or RDP server? Open an upgrade or support ticket from the service card.
        </p>
      )}
    </div>
  );
}

function Spec({ label, value }: { label: string; value: string }) {
  return (
    <div className="rounded-xl border border-line bg-elevated/50 px-3 py-2.5">
      <span className="block text-[10px] font-bold uppercase tracking-wider text-muted">{label}</span>
      <span className="mt-0.5 block text-sm font-bold text-ink">{value}</span>
    </div>
  );
}

function Row({ label, value, icon }: { label: string; value: React.ReactNode; icon: React.ReactNode }) {
  return (
    <div className="flex items-start gap-2.5">
      <span className="mt-0.5 text-muted/70">{icon}</span>
      <div className="min-w-0">
        <dt className="text-[10px] font-bold uppercase tracking-wider text-muted">{label}</dt>
        <dd className="mt-0.5 break-words font-semibold text-ink">{value}</dd>
      </div>
    </div>
  );
}
