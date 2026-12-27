import Link from 'next/link';
import { redirect } from 'next/navigation';
import type { Metadata } from 'next';
import { ArrowRight, Monitor, PlusCircle, Server } from 'lucide-react';
import { CategoryIcon } from '@/components/category-icon';
import { Disclosure } from '@/components/disclosure';
import { RenewButton } from '@/components/service-actions';
import { Badge, ButtonLink, EmptyState, PageHeader, StatusBadge } from '@/components/ui';
import { getViewer } from '@/lib/auth';
import { CATEGORIES, type CurrencyCode, type ProductCategoryCode } from '@/lib/constants';
import { getEffectiveRates } from '@/lib/currency';
import { formatDate, formatMoney, roundMoney } from '@/lib/format';
import { prisma } from '@/lib/prisma';

export const dynamic = 'force-dynamic';
export const metadata: Metadata = { title: 'VPS & RDP' };

const TYPES = ['LINUX_VPS', 'RDP', 'WINDOWS_VPS', 'DEDICATED'];

export default async function VpsRdpPage() {
  const viewer = await getViewer();
  if (!viewer) redirect('/login?next=/dashboard/vps-rdp');
  const [services, products, ratesResult] = await Promise.all([
    prisma.hostingService.findMany({ where: { userId: viewer.id, archivedAt: null, type: { in: TYPES as ProductCategoryCode[] } }, orderBy: { createdAt: 'desc' } }),
    prisma.product.findMany({ where: { isActive: true, category: { in: TYPES as ProductCategoryCode[] } }, orderBy: { sortOrder: 'asc' }, include: { configurations: { orderBy: { sortOrder: 'asc' }, take: 1 } } }),
    getEffectiveRates(),
  ]);
  const currency = viewer.currency as CurrencyCode;
  const rate = ratesResult.rates[currency] || 1;

  return (
    <div>
      <PageHeader title="VPS & RDP" description="Your virtual servers, Windows desktops and dedicated machines in one place. These services are fulfilled by our infrastructure team; renewals are instant from your wallet." actions={<ButtonLink href="/pricing?category=LINUX_VPS" size="md"><PlusCircle className="h-4 w-4" /> Order VPS or RDP</ButtonLink>} />

      <section className="mb-8">
        <h2 className="mb-3 font-display text-base font-bold text-ink">Your VPS, RDP & dedicated services ({services.length})</h2>
        {services.length === 0 ? (
          <div className="card-base"><EmptyState compact icon={Server} title="No VPS or RDP services yet" description="Choose a plan below to get started. Every server includes a dedicated IPv4, full root or administrator access and NVMe storage." /></div>
        ) : (
          <div className="space-y-3">
            {services.map((service) => {
              const config = (service.configuration ?? {}) as Record<string, unknown>;
              const renewalUsd = Number(config.renewalBaseUsd ?? 0);
              const canRenew = Boolean(service.nextDueAt) && !['CANCELLED', 'TERMINATED'].includes(service.status) && !service.cancellationRequestedAt;
              return (
                <div key={service.id} className="card-base p-4 sm:p-5">
                  <div className="flex flex-wrap items-center gap-4">
                    <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl border border-brand/20 bg-brand-soft text-brand"><CategoryIcon category={service.type} className="h-5 w-5" /></span>
                    <div className="min-w-0 flex-1">
                      <div className="flex flex-wrap items-center gap-2"><Link href={`/dashboard/services/${service.id}`} className="text-sm font-bold text-ink hover:text-brand">{service.name}</Link><StatusBadge status={service.status} /></div>
                      <p className="mt-1 text-xs text-muted">{service.location ?? 'Location pending'} · {service.operatingSystem ?? CATEGORIES[service.type as ProductCategoryCode]?.label}</p>
                    </div>
                    {canRenew && <RenewButton serviceId={service.id} size="sm" variant="secondary" label="Renew" />}
                    <Link href={`/dashboard/services/${service.id}`} className="inline-flex h-8 items-center gap-1 rounded-lg bg-brand px-3 text-xs font-bold text-brand-ink transition hover:bg-brand-strong motion-safe:active:scale-[0.97]">Manage <ArrowRight className="h-3.5 w-3.5" /></Link>
                  </div>
                  <Disclosure className="mt-3 border-t border-line pt-3" summary={<span className="text-xs font-bold text-muted">Specifications and renewal</span>}>
                    <p className="text-xs text-muted">{Number(service.cpuCores)} vCPU · {Math.round(Number(service.memoryMb) / 1024)} GB RAM · {Math.round(Number(service.diskMb) / 1024)} GB NVMe</p>
                    <p className="mt-1 text-[11px] text-muted">{service.nextDueAt ? `Renews ${formatDate(service.nextDueAt)} · ${formatMoney(roundMoney(renewalUsd * rate), currency)}` : 'Renewal date is set after setup'}</p>
                  </Disclosure>
                </div>
              );
            })}
          </div>
        )}
      </section>

      <section>
        <h2 className="mb-3 font-display text-base font-bold text-ink">Available VPS, RDP & dedicated plans</h2>
        <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
          {products.map((product) => {
            const priceUsd = Number(product.basePriceUsd) + Number(product.configurations[0]?.priceDeltaUsd ?? 0);
            return (
              <Link key={product.id} href={`/checkout?product=${product.slug}`} className="group card-base flex flex-col p-5 transition hover:-translate-y-0.5 hover:border-brand/40">
                <div className="flex items-start justify-between gap-2"><span className="flex h-9 w-9 items-center justify-center rounded-xl border border-brand/20 bg-brand-soft text-brand">{product.category === 'RDP' || product.category === 'WINDOWS_VPS' ? <Monitor className="h-4 w-4" /> : <Server className="h-4 w-4" />}</span><Badge variant="outline">{CATEGORIES[product.category as ProductCategoryCode]?.short ?? product.category}</Badge></div>
                <h3 className="mt-3.5 font-display text-base font-bold text-ink">{product.name}</h3>
                <p className="mt-1.5 flex-1 text-xs leading-relaxed text-muted">{product.tagline}</p>
                <p className="mt-4 font-display text-xl font-extrabold tracking-tight text-ink">{formatMoney(roundMoney(priceUsd * rate), currency)}<span className="text-[11px] font-normal text-muted">/mo</span></p>
                <span className="mt-2 inline-flex items-center gap-1 text-xs font-bold text-brand">Configure <ArrowRight className="h-3.5 w-3.5 transition group-hover:translate-x-0.5" /></span>
              </Link>
            );
          })}
        </div>
      </section>
    </div>
  );
}
