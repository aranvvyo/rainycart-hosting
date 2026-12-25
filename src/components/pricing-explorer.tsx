'use client';

import Link from 'next/link';
import { useMemo, useState } from 'react';
import { ArrowRight, Check, ChevronDown, Cpu, Globe2, HardDrive, MemoryStick, Network, ShieldCheck, SlidersHorizontal, Sparkles } from 'lucide-react';
import { CurrencySelector } from '@/components/nav-controls';
import { useCurrency } from '@/components/providers';
import { CategoryIcon } from '@/components/category-icon';
import { Badge, buttonClass } from '@/components/ui';
import { BILLING_CYCLE_CODES, BILLING_CYCLES, type BillingCycleCode, type CurrencyCode } from '@/lib/constants';
import { calculateQuote, PricingError, type CatalogProduct } from '@/lib/pricing';
import { formatMoney, mbToGb } from '@/lib/format';
import { cn } from '@/lib/utils';

export function PricingExplorer({
  products,
  initialCycle = 'MONTHLY',
  taxPercent = 0,
}: {
  products: CatalogProduct[];
  initialCycle?: BillingCycleCode;
  taxPercent?: number;
}) {
  const [cycle, setCycle] = useState<BillingCycleCode>(initialCycle);
  const { currency, rates } = useCurrency();
  const cycleMeta = BILLING_CYCLES[cycle];
  const cycleMonths = cycleMeta.months;

  return (
    <div>
      <div className="sticky top-[72px] z-30 -mx-5 mb-8 border-y border-line bg-bg/85 px-5 py-3 backdrop-blur-xl sm:mx-0 sm:rounded-2xl sm:border sm:px-4">
        <div className="flex flex-col gap-3 lg:flex-row lg:items-center lg:justify-between">
          <div className="no-scrollbar flex items-center gap-1 overflow-x-auto rounded-xl border border-line bg-surface p-1" role="tablist" aria-label="Billing cycle">
            {BILLING_CYCLE_CODES.map((code) => {
              const discount = products[0]?.billingDiscounts?.[code] ?? 0;
              return (
                <button
                  key={code}
                  type="button"
                  role="tab"
                  aria-selected={cycle === code}
                  onClick={() => setCycle(code)}
                  className={cn(
                    'relative flex shrink-0 items-center gap-1.5 rounded-lg px-3.5 py-2 text-sm font-semibold transition-all duration-200',
                    cycle === code ? 'bg-brand text-brand-ink shadow-sm' : 'text-muted hover:text-ink'
                  )}
                >
                  {BILLING_CYCLES[code].label}
                  {discount > 0 && (
                    <span
                      className={cn(
                        'rounded-full px-1.5 py-0.5 text-[9px] font-extrabold uppercase tracking-wide',
                        cycle === code ? 'bg-black/15 text-brand-ink' : 'bg-brand-soft text-brand'
                      )}
                    >
                      -{discount}%
                    </span>
                  )}
                </button>
              );
            })}
          </div>
          <div className="flex items-center justify-between gap-3 sm:justify-end">
            <span className="flex items-center gap-1.5 text-xs font-semibold text-muted">
              <Globe2 className="h-3.5 w-3.5" /> Display currency
            </span>
            <CurrencySelector compact />
          </div>
        </div>
      </div>

      <div className="mb-6 flex flex-wrap items-center gap-x-5 gap-y-2 text-xs text-muted">
        <span className="inline-flex items-center gap-1.5"><ShieldCheck className="h-3.5 w-3.5 text-brand" /> Server-side price verification</span>
        <span className="inline-flex items-center gap-1.5"><Sparkles className="h-3.5 w-3.5 text-brand" /> No hidden setup fees unless shown</span>
        <span className="inline-flex items-center gap-1.5"><Check className="h-3.5 w-3.5 text-brand" /> Billed every {cycleMonths} month{cycleMonths > 1 ? 's' : ''}</span>
        {taxPercent > 0 && <span>Tax: {taxPercent}% added at checkout</span>}
      </div>

      <div className="grid gap-5 xl:grid-cols-2">
        {products.map((product) => (
          <PricingCard
            key={product.id + cycle + currency}
            product={product}
            cycle={cycle}
            currency={currency}
            rate={rates[currency] || 1}
            taxPercent={taxPercent}
          />
        ))}
      </div>
    </div>
  );
}

function PricingCard({
  product,
  cycle,
  currency,
  rate,
  taxPercent,
}: {
  product: CatalogProduct;
  cycle: BillingCycleCode;
  currency: CurrencyCode;
  rate: number;
  taxPercent: number;
}) {
  const defaultConfig = product.configurations.find((c) => c.isDefault) ?? product.configurations[0];
  const [configId, setConfigId] = useState(defaultConfig?.id ?? '');
  const [addonIds, setAddonIds] = useState<string[]>([]);
  const [location, setLocation] = useState(product.locations[0] ?? '');
  const [os, setOs] = useState(product.operatingSystems[0] ?? '');

  const quote = useMemo(() => {
    try {
      return {
        value: calculateQuote({
          product,
          configurationId: configId,
          addonIds,
          billingCycle: cycle,
          currency,
          rate,
          taxPercent,
        }),
        error: null as string | null,
      };
    } catch (error) {
      return { value: null, error: error instanceof PricingError ? error.message : 'Could not calculate a price.' };
    }
  }, [product, configId, addonIds, cycle, currency, rate, taxPercent]);

  const params = new URLSearchParams({
    product: product.slug,
    cycle,
    currency,
    ...(configId ? { config: configId } : {}),
    ...(addonIds.length ? { addons: addonIds.join(',') } : {}),
    ...(location ? { location } : {}),
    ...(os ? { os } : {}),
  });

  const config = product.configurations.find((c) => c.id === configId) ?? defaultConfig;

  return (
    <article data-stagger className={cn('card-base flex flex-col p-5 sm:p-6', product.isFeatured && 'border-brand/35')}>
      <div className="flex items-start justify-between gap-4">
        <div className="flex items-start gap-3.5">
          <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl border border-brand/20 bg-brand-soft text-brand">
            <CategoryIcon category={product.category} className="h-5 w-5" />
          </div>
          <div>
            <div className="flex flex-wrap items-center gap-2">
              <h3 className="font-display text-lg font-bold tracking-tight text-ink">{product.name}</h3>
              {product.isFeatured && <Badge variant="success">Popular</Badge>}
              {!product.pterodactylReady && <Badge variant="warning">Setup pending</Badge>}
            </div>
            <p className="mt-1 text-sm leading-relaxed text-muted">{product.tagline}</p>
          </div>
        </div>
        <div className="shrink-0 text-right">
          <div className="font-display text-2xl font-bold tracking-[-0.04em] text-ink sm:text-[28px]">
            {quote.value ? formatMoney(quote.value.total, currency) : '—'}
          </div>
          <div className="mt-0.5 text-[11px] font-semibold text-muted">
            per {BILLING_CYCLES[cycle].short}
            {quote.value && quote.value.months > 1 && (
              <span className="block font-normal">{formatMoney(quote.value.total / quote.value.months, currency)}/mo</span>
            )}
          </div>
        </div>
      </div>

      {quote.value && (
        <div className="mt-5 grid grid-cols-2 gap-2 sm:grid-cols-4">
          <Resource icon={<Cpu className="h-3.5 w-3.5" />} label="CPU" value={`${quote.value.cpuCores} vCPU`} />
          <Resource icon={<MemoryStick className="h-3.5 w-3.5" />} label="Memory" value={`${mbToGb(quote.value.memoryMb)} GB`} />
          <Resource icon={<HardDrive className="h-3.5 w-3.5" />} label="NVMe" value={`${mbToGb(quote.value.diskMb)} GB`} />
          <Resource icon={<Network className="h-3.5 w-3.5" />} label="Transfer" value={`${quote.value.bandwidthTb} TB`} />
        </div>
      )}

      <div className="mt-5 flex flex-wrap gap-1.5">
        {product.features.slice(0, 3).map((feature) => (
          <span key={feature} className="rounded-full border border-line bg-elevated/60 px-2.5 py-1 text-[11px] font-medium text-muted">
            {feature}
          </span>
        ))}
      </div>

      <details className="group mt-5 rounded-xl border border-line bg-elevated/40">
        <summary className="flex cursor-pointer items-center justify-between gap-3 px-4 py-3 text-sm font-bold text-ink transition hover:text-brand">
          <span className="inline-flex items-center gap-2">
            <SlidersHorizontal className="h-4 w-4 text-brand" />
            Compare resources, location, OS &amp; add-ons
          </span>
          <ChevronDown className="h-4 w-4 text-muted transition-transform duration-300 group-open:rotate-180" />
        </summary>
        <div className="space-y-4 border-t border-line px-4 py-4">
          <div>
            <p className="field-label">Resource configuration</p>
            <div className="grid gap-2 sm:grid-cols-2">
              {product.configurations.map((option) => {
                const selected = option.id === configId;
                return (
                  <button
                    key={option.id}
                    type="button"
                    onClick={() => setConfigId(option.id)}
                    aria-pressed={selected}
                    className={cn(
                      'rounded-xl border px-3 py-2.5 text-left transition-all',
                      selected ? 'border-brand bg-brand-soft shadow-[0_0_0_1px_rgb(var(--brand)/0.35)]' : 'border-line bg-card hover:border-brand/40'
                    )}
                  >
                    <span className="flex items-center justify-between gap-2 text-sm font-bold text-ink">
                      {option.name}
                      {selected && <Check className="h-3.5 w-3.5 text-brand" strokeWidth={2.6} />}
                    </span>
                    <span className="mt-1 block text-[11px] leading-relaxed text-muted">
                      {option.cpuCores} vCPU · {mbToGb(option.memoryMb)} GB RAM · {mbToGb(option.diskMb)} GB · {option.bandwidthTb} TB
                      {option.priceDeltaUsd > 0 ? ` · +${formatMoney(option.priceDeltaUsd * rate, currency)}/mo` : ' · included'}
                    </span>
                  </button>
                );
              })}
            </div>
          </div>

          <div className="grid gap-3 sm:grid-cols-2">
            <label>
              <span className="field-label">Server location</span>
              <select className="input-base" value={location} onChange={(event) => setLocation(event.target.value)}>
                {product.locations.map((option) => (
                  <option key={option} value={option}>{option}</option>
                ))}
              </select>
            </label>
            <label>
              <span className="field-label">{product.category === 'MINECRAFT' || product.category === 'GAME_SERVER' ? 'Game type' : 'Operating system'}</span>
              <select className="input-base" value={os} onChange={(event) => setOs(event.target.value)}>
                {product.operatingSystems.map((option) => (
                  <option key={option} value={option}>{option}</option>
                ))}
              </select>
            </label>
          </div>

          {product.addons.length > 0 && (
            <div>
              <p className="field-label">Add-ons <span className="normal-case tracking-normal text-muted/70">(per month, added to every cycle)</span></p>
              <div className="space-y-2">
                {product.addons.map((addon) => {
                  const checked = addonIds.includes(addon.id);
                  return (
                    <label
                      key={addon.id}
                      className={cn(
                        'flex cursor-pointer items-start gap-3 rounded-xl border px-3 py-2.5 transition',
                        checked ? 'border-brand/50 bg-brand-soft/60' : 'border-line bg-card hover:border-brand/30'
                      )}
                    >
                      <input
                        type="checkbox"
                        checked={checked}
                        onChange={(event) =>
                          setAddonIds((current) => (event.target.checked ? [...current, addon.id] : current.filter((id) => id !== addon.id)))
                        }
                        className="mt-0.5 h-4 w-4 accent-[rgb(var(--brand))]"
                      />
                      <span className="flex-1 text-xs leading-relaxed">
                        <span className="block font-bold text-ink">{addon.name}</span>
                        <span className="block text-muted">{addon.description ?? 'Optional extra'}</span>
                      </span>
                      <span className="text-xs font-bold text-ink">+{formatMoney(addon.priceUsd * rate, currency)}/mo</span>
                    </label>
                  );
                })}
              </div>
            </div>
          )}

          {quote.value && (
            <div className="space-y-1.5 rounded-xl border border-line bg-card px-3.5 py-3 text-xs">
              <div className="flex justify-between text-muted"><span>Subtotal</span><span>{formatMoney(quote.value.subtotal, currency)}</span></div>
              {quote.value.discount > 0 && <div className="flex justify-between text-brand"><span>Cycle discount</span><span>−{formatMoney(quote.value.discount, currency)}</span></div>}
              {quote.value.tax > 0 && <div className="flex justify-between text-muted"><span>Tax</span><span>{formatMoney(quote.value.tax, currency)}</span></div>}
              <div className="flex justify-between border-t border-line pt-1.5 text-sm font-bold text-ink">
                <span>Total due today</span><span>{formatMoney(quote.value.total, currency)}</span>
              </div>
            </div>
          )}
          {quote.error && <p className="text-xs font-medium text-danger">{quote.error}</p>}
        </div>
      </details>

      <div className="mt-5 flex items-center justify-between gap-3">
        <div className="min-w-0">
          <p className="truncate text-[11px] text-muted">
            {config?.name} · {location || 'Global'}
          </p>
          {quote.value && quote.value.discount > 0 && (
            <p className="text-[11px] font-semibold text-brand">You save {formatMoney(quote.value.discount, currency)}</p>
          )}
        </div>
        <Link href={`/checkout?${params.toString()}`} className={buttonClass(product.pterodactylReady ? 'primary' : 'secondary', 'md', 'shrink-0')}>
          {product.pterodactylReady ? 'Configure & buy' : 'Preview checkout'}
          <ArrowRight className="h-4 w-4" />
        </Link>
      </div>
    </article>
  );
}

function Resource({ icon, label, value }: { icon: React.ReactNode; label: string; value: string }) {
  return (
    <div className="rounded-xl border border-line bg-elevated/50 px-3 py-2.5">
      <div className="flex items-center gap-1.5 text-[10px] font-bold uppercase tracking-wider text-muted">
        <span className="text-brand">{icon}</span>
        {label}
      </div>
      <div className="mt-1 text-sm font-bold text-ink">{value}</div>
    </div>
  );
}
