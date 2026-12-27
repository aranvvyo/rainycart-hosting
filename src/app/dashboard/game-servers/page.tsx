import Link from 'next/link';
import { redirect } from 'next/navigation';
import type { Metadata } from 'next';
import { ArrowRight, Gamepad2, PlusCircle, Terminal } from 'lucide-react';
import { CategoryIcon } from '@/components/category-icon';
import { RenewButton } from '@/components/service-actions';
import { Badge, ButtonLink, EmptyState, PageHeader, StatusBadge } from '@/components/ui';
import { getViewer } from '@/lib/auth';
import { CATEGORIES, type CurrencyCode, type ProductCategoryCode } from '@/lib/constants';
import { getEffectiveRates } from '@/lib/currency';
import { formatDate, formatMoney, mbToGb, roundMoney } from '@/lib/format';
import { prisma } from '@/lib/prisma';

export const dynamic = 'force-dynamic';
export const metadata: Metadata = { title: 'Game Servers' };

const TYPES = ['GAME_SERVER', 'MINECRAFT'];

export default async function GameServersPage() {
  const viewer = await getViewer();
  if (!viewer) redirect('/login?next=/dashboard/game-servers');
  const [services, products, ratesResult] = await Promise.all([
    prisma.hostingService.findMany({ where: { userId: viewer.id, archivedAt: null, type: { in: TYPES as ProductCategoryCode[] } }, orderBy: { createdAt: 'desc' }, include: { pterodactylMapping: true } }),
    prisma.product.findMany({ where: { isActive: true, category: { in: TYPES as ProductCategoryCode[] } }, orderBy: { sortOrder: 'asc' }, include: { configurations: { orderBy: { sortOrder: 'asc' }, take: 1 } } }),
    getEffectiveRates(),
  ]);
  const currency = viewer.currency as CurrencyCode;
  const rate = ratesResult.rates[currency] || 1;

  return (
    <div>
      <PageHeader title="Game Servers" description="Pterodactyl-powered Minecraft and game servers with a live console, power controls, real resource graphs, backups and startup settings. Servers are provisioned automatically after verified payment." actions={<ButtonLink href="/pricing?category=MINECRAFT" size="md"><PlusCircle className="h-4 w-4" /> Order game server</ButtonLink>} />

      <section className="mb-8">
        <h2 className="mb-3 font-display text-base font-bold text-ink">Your game servers ({services.length})</h2>
        {services.length === 0 ? (
          <div className="card-base"><EmptyState compact icon={Gamepad2} title="No game servers yet" description="Pick a Minecraft Java, Bedrock or game plan below. Choose your game type, resources and location, then manage everything from the dashboard." /></div>
        ) : (
          <div className="space-y-3">
            {services.map((service) => {
              const config = (service.configuration ?? {}) as Record<string, unknown>;
              const renewalUsd = Number(config.renewalBaseUsd ?? 0);
              const canRenew = Boolean(service.nextDueAt) && !['CANCELLED', 'TERMINATED'].includes(service.status) && !service.cancellationRequestedAt;
              const hasConsole = Boolean(service.pterodactylMapping && service.externalId);
              return (
                <div key={service.id} className="card-base flex flex-wrap items-center gap-4 p-4 sm:p-5">
                  <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl border border-fuchsia-400/25 bg-fuchsia-400/10 text-fuchsia-400"><CategoryIcon category={service.type} className="h-5 w-5" /></span>
                  <div className="min-w-0 flex-1">
                    <div className="flex flex-wrap items-center gap-2"><Link href={`/dashboard/services/${service.id}`} className="text-sm font-bold text-ink hover:text-brand">{service.name}</Link><StatusBadge status={service.status} />{hasConsole && <Badge variant="success"><Terminal className="h-3 w-3" /> Console ready</Badge>}</div>
                    <p className="mt-1 text-xs text-muted">{service.operatingSystem ?? 'Game'} · {Number(service.cpuCores)} vCPU · {mbToGb(service.memoryMb)} GB RAM · {mbToGb(service.diskMb)} GB disk · {service.location ?? 'Location pending'}</p>
                    <p className="mt-1 text-[11px] text-muted">{service.nextDueAt ? `Renews ${formatDate(service.nextDueAt)} · ${formatMoney(roundMoney(renewalUsd * rate), currency)}` : 'Provisioning in progress · renewal date starts when active'}</p>
                  </div>
                  {canRenew && <RenewButton serviceId={service.id} size="sm" variant="secondary" label="Renew" />}
                  {hasConsole && <Link href={`/dashboard/services/${service.id}#console`} className="inline-flex h-8 items-center gap-1.5 rounded-lg border border-line bg-card px-3 text-xs font-bold text-ink transition hover:border-brand/40"><Terminal className="h-3.5 w-3.5 text-brand" /> Console</Link>}
                  <Link href={`/dashboard/services/${service.id}`} className="inline-flex h-8 items-center gap-1 rounded-lg bg-brand px-3 text-xs font-bold text-brand-ink transition hover:bg-brand-strong">Manage <ArrowRight className="h-3.5 w-3.5" /></Link>
                </div>
              );
            })}
          </div>
        )}
      </section>

      <section className="mb-8">
        <h2 className="mb-3 font-display text-base font-bold text-ink">Game & Minecraft plans</h2>
        <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3">
          {products.map((product) => {
            const priceUsd = Number(product.basePriceUsd) + Number(product.configurations[0]?.priceDeltaUsd ?? 0);
            const ready = Boolean(product.pterodactylPanelId);
            return (
              <Link key={product.id} href={`/checkout?product=${product.slug}`} className="group card-base flex flex-col p-5 transition hover:-translate-y-0.5 hover:border-brand/40">
                <div className="flex items-start justify-between gap-2"><span className="flex h-10 w-10 items-center justify-center rounded-xl border border-fuchsia-400/25 bg-fuchsia-400/10 text-fuchsia-400"><Gamepad2 className="h-5 w-5" /></span><Badge variant={ready ? 'success' : 'warning'}>{ready ? 'Available' : 'Setup pending'}</Badge></div>
                <h3 className="mt-4 font-display text-base font-bold text-ink">{product.name}</h3>
                <p className="mt-1.5 flex-1 text-xs leading-relaxed text-muted">{product.tagline || CATEGORIES[product.category as ProductCategoryCode]?.description}</p>
                <p className="mt-4 font-display text-xl font-extrabold tracking-tight text-ink">{formatMoney(roundMoney(priceUsd * rate), currency)}<span className="text-[11px] font-normal text-muted">/mo</span></p>
                <span className="mt-2 inline-flex items-center gap-1 text-xs font-bold text-brand">{ready ? 'Configure' : 'View plan'} <ArrowRight className="h-3.5 w-3.5 transition group-hover:translate-x-0.5" /></span>
              </Link>
            );
          })}
        </div>
      </section>

      <div className="rounded-2xl border border-line bg-card p-5 text-xs leading-relaxed text-muted shadow-soft">
        <strong className="font-bold text-ink">How game hosting works:</strong> after payment is verified, our backend creates your server through the Pterodactyl Application API, assigns an allocation and saves the server ID. The console, power controls and resource graphs use the Client API and only appear when the panel is fully configured. No simulated server data is ever shown.
      </div>
    </div>
  );
}
