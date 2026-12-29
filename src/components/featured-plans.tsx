'use client';

import Link from 'next/link';
import { ArrowRight, Check, Cpu, HardDrive, MemoryStick, Network } from 'lucide-react';
import { useCurrency } from '@/components/providers';
import { CategoryIcon } from '@/components/category-icon';
import { buttonClass } from '@/components/ui';
import type { CatalogProduct } from '@/lib/pricing';
import { mbToGb } from '@/lib/format';

export function FeaturedPlans({ products, inrRate = 0 }: { products: CatalogProduct[]; inrRate?: number }) {
  const { currency, rates } = useCurrency();
  return (
    <div className="grid gap-5 md:grid-cols-3">
      {products.map((product, index) => {
        const config = product.configurations.find((c) => c.isDefault) ?? product.configurations[0];
        const monthlyUsd = product.basePriceUsd + (config?.priceDeltaUsd ?? 0);
        const price = Math.round(monthlyUsd * (rates[currency] || 1) * 100) / 100;
        const formatted = new Intl.NumberFormat(currency === 'INR' ? 'en-IN' : 'en-US', {
          style: 'currency',
          currency,
          maximumFractionDigits: 2,
        }).format(price);
        const highlight = index === 1;
        return (
          <article
            key={product.id}
            data-stagger
            className={`relative flex flex-col rounded-3xl border p-6 transition-all duration-300 hover:-translate-y-1 sm:p-7 ${
              highlight
                ? 'border-brand/45 bg-card shadow-[0_28px_70px_-36px_rgb(var(--brand)/0.65)]'
                : 'border-line bg-card shadow-soft hover:border-brand/30'
            }`}
          >
            {highlight && (
              <span className="absolute -top-3 left-1/2 -translate-x-1/2 rounded-full bg-brand px-3 py-1 text-[10px] font-extrabold uppercase tracking-[0.16em] text-brand-ink">
                Most popular
              </span>
            )}
            <div className="flex items-start justify-between gap-3">
              <div className="flex h-11 w-11 items-center justify-center rounded-xl border border-brand/20 bg-brand-soft text-brand">
                <CategoryIcon category={product.category} className="h-5 w-5" />
              </div>
              <span className="rounded-full border border-line bg-elevated px-2.5 py-1 text-[10px] font-bold uppercase tracking-wider text-muted">
                {config?.name ?? 'Standard'}
              </span>
            </div>
            <h3 className="mt-5 font-display text-xl font-bold tracking-tight text-ink">{product.name}</h3>
            <p className="mt-2 min-h-[42px] text-sm leading-relaxed text-muted">{product.tagline}</p>
            <div className="mt-5 flex flex-wrap items-end gap-x-1.5 gap-y-1">
              <span className="text-xs font-semibold text-muted">from</span>
              <span className="font-display text-4xl font-bold tracking-[-0.04em] text-ink">{formatted}</span>
              <span className="pb-1 text-sm text-muted">/mo</span>
            </div>
            {currency !== 'INR' && inrRate > 0 && (
              <p className="mt-1 text-xs font-semibold text-muted">
                ≈ {new Intl.NumberFormat('en-IN', { style: 'currency', currency: 'INR', maximumFractionDigits: 0 }).format(Math.round(monthlyUsd * inrRate))}/mo in INR
              </p>
            )}
            <p className="mt-2 text-[11px] font-semibold text-muted">
              Status: <span className={product.pterodactylReady || product.category !== 'GAME_SERVER' ? 'text-brand' : 'text-warning'}>{product.pterodactylReady || product.category !== 'GAME_SERVER' ? 'Available to order' : 'Setup pending'}</span>
            </p>
            <div className="mt-6 grid grid-cols-2 gap-2.5 text-xs">
              <Spec icon={<Cpu className="h-3.5 w-3.5" />} label={`${config?.cpuCores ?? 0} vCPU`} />
              <Spec icon={<MemoryStick className="h-3.5 w-3.5" />} label={`${mbToGb(config?.memoryMb ?? 0)} GB RAM`} />
              <Spec icon={<HardDrive className="h-3.5 w-3.5" />} label={`${mbToGb(config?.diskMb ?? 0)} GB NVMe`} />
              <Spec icon={<Network className="h-3.5 w-3.5" />} label={`${config?.bandwidthTb ?? 0} TB transfer`} />
            </div>
            <ul className="mt-6 space-y-2.5">
              {product.features.slice(0, 4).map((feature) => (
                <li key={feature} className="flex items-start gap-2 text-sm text-muted">
                  <Check className="mt-0.5 h-4 w-4 shrink-0 text-brand" strokeWidth={2.4} />
                  {feature}
                </li>
              ))}
            </ul>
            <Link
              href={`/checkout?product=${product.slug}${highlight ? '&cycle=ANNUAL' : ''}`}
              className={buttonClass(highlight ? 'primary' : 'secondary', 'md', 'mt-7 w-full')}
            >
              Configure &amp; buy
              <ArrowRight className="h-4 w-4" />
            </Link>
          </article>
        );
      })}
    </div>
  );
}

function Spec({ icon, label }: { icon: React.ReactNode; label: string }) {
  return (
    <div className="flex items-center gap-1.5 rounded-lg border border-line bg-elevated/60 px-2.5 py-2 font-semibold text-muted">
      <span className="text-brand">{icon}</span>
      <span className="truncate">{label}</span>
    </div>
  );
}
