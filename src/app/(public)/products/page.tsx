import Link from 'next/link';
import type { Metadata } from 'next';
import { ArrowRight, Check, Cpu, HardDrive, Layers, MemoryStick, Network } from 'lucide-react';
import { CategoryIcon } from '@/components/category-icon';
import { SpotlightCard, Stagger } from '@/components/motion';
import { Badge, ButtonLink, EmptyState, SectionHeading, buttonClass } from '@/components/ui';
import { CATEGORIES, type ProductCategoryCode } from '@/lib/constants';
import { getCatalogProducts } from '@/lib/catalog';
import { mbToGb } from '@/lib/format';

export const dynamic = 'force-dynamic';
export const metadata: Metadata = {
  title: 'Hosting Products',
  description: 'Explore Linux VPS, Windows RDP, Windows VPS, dedicated servers, game servers, Minecraft hosting and custom solutions from Swappy.',
};

const ORDER: ProductCategoryCode[] = ['LINUX_VPS', 'RDP', 'WINDOWS_VPS', 'DEDICATED', 'GAME_SERVER', 'MINECRAFT', 'CUSTOM'];

export default async function ProductsPage() {
  const products = await getCatalogProducts();
  const grouped = new Map<string, typeof products>();
  for (const product of products) {
    grouped.set(product.category, [...(grouped.get(product.category) ?? []), product]);
  }

  return (
    <div className="pb-6 pt-12 sm:pt-16">
      <div className="container-x">
        <SectionHeading
          align="left"
          eyebrow="Product catalog"
          title="Find the right server for the job"
          description="Every product below is available in the live catalog. Pricing, configurations and availability come straight from the store database."
          className="max-w-3xl"
        />
        <div className="no-scrollbar mt-8 flex gap-2 overflow-x-auto pb-2">
          {ORDER.filter((category) => grouped.has(category)).map((category) => (
            <a
              key={category}
              href={`#${category.toLowerCase()}`}
              className="inline-flex shrink-0 items-center gap-2 rounded-full border border-line bg-card px-3.5 py-2 text-xs font-bold text-muted transition hover:border-brand/40 hover:text-ink"
            >
              <CategoryIcon category={category} className="h-3.5 w-3.5 text-brand" />
              {CATEGORIES[category].label}
            </a>
          ))}
        </div>
      </div>

      <div className="container-x mt-12 space-y-20">
        {ORDER.filter((category) => grouped.has(category)).map((category) => {
          const meta = CATEGORIES[category];
          const items = grouped.get(category) ?? [];
          return (
            <section key={category} id={category.toLowerCase()} className="scroll-mt-28">
              <div className="mb-7 flex flex-col gap-3 border-b border-line pb-6 sm:flex-row sm:items-end sm:justify-between">
                <div className="flex items-start gap-4">
                  <span className="flex h-12 w-12 shrink-0 items-center justify-center rounded-2xl border border-brand/20 bg-brand-soft text-brand">
                    <CategoryIcon category={category} className="h-6 w-6" />
                  </span>
                  <div>
                    <h2 className="font-display text-2xl font-bold tracking-[-0.03em] text-ink sm:text-3xl">{meta.label}</h2>
                    <p className="mt-1.5 max-w-2xl text-sm leading-relaxed text-muted">{meta.description}</p>
                  </div>
                </div>
                <ButtonLink href={`/pricing`} variant="ghost" size="sm" className="w-fit shrink-0">
                  Compare with other plans <ArrowRight className="h-3.5 w-3.5" />
                </ButtonLink>
              </div>
              {items.length === 0 ? (
                <div className="card-base">
                  <EmptyState title="No plans in this category yet" description="Our team is preparing something here. Check back soon or contact us for a custom quote." />
                </div>
              ) : (
                <Stagger className="grid gap-5 lg:grid-cols-2" gap={75}>
                  {items.map((product) => {
                    const defaultConfig = product.configurations.find((c) => c.isDefault) ?? product.configurations[0];
                    return (
                      <SpotlightCard
                        key={product.id}
                        className={`group flex flex-col rounded-3xl border bg-card p-6 shadow-soft transition-all duration-300 hover:-translate-y-1 hover:shadow-lift sm:p-7 ${
                          product.isFeatured ? 'border-brand/35' : 'border-line hover:border-brand/30'
                        }`}
                      >
                        {product.imageUrl && (
                          <div className="mb-5 overflow-hidden rounded-2xl border border-line bg-elevated">
                            <img src={product.imageUrl} alt={`${product.name} preview`} width={640} height={144} className="h-36 w-full object-cover" loading="lazy" decoding="async" />
                          </div>
                        )}
                        <div className="flex items-start justify-between gap-4">
                          <div>
                            <div className="flex flex-wrap items-center gap-2">
                              <h3 className="font-display text-xl font-bold tracking-tight text-ink">{product.name}</h3>
                              {product.isFeatured && <Badge variant="success">Popular</Badge>}
                              {!product.automatedReady && <Badge variant="warning">Setup pending</Badge>}
                            </div>
                            <p className="mt-2 text-sm leading-relaxed text-muted">{product.tagline}</p>
                          </div>
                          <span className="hidden shrink-0 rounded-2xl border border-line bg-elevated px-3 py-2 text-center sm:block">
                            <span className="block text-[9px] font-bold uppercase tracking-wider text-muted">from</span>
                            <span className="font-display text-lg font-bold text-ink">${product.basePriceUsd.toFixed(2)}</span>
                            <span className="block text-[9px] text-muted">USD / mo</span>
                          </span>
                        </div>

                        <p className="mt-4 text-sm leading-relaxed text-muted">{product.description}</p>

                        <div className="mt-5 grid grid-cols-2 gap-2.5 sm:grid-cols-4">
                          {[
                            { icon: Cpu, label: 'CPU', value: `${defaultConfig?.cpuCores ?? 0} vCPU` },
                            { icon: MemoryStick, label: 'RAM', value: `${mbToGb(defaultConfig?.memoryMb ?? 0)} GB` },
                            { icon: HardDrive, label: 'Storage', value: `${mbToGb(defaultConfig?.diskMb ?? 0)} GB` },
                            { icon: Network, label: 'Transfer', value: `${defaultConfig?.bandwidthTb ?? 0} TB` },
                          ].map((spec) => (
                            <div key={spec.label} className="rounded-xl border border-line bg-elevated/50 px-3 py-2.5">
                              <div className="flex items-center gap-1.5 text-[10px] font-bold uppercase tracking-wider text-muted">
                                <spec.icon className="h-3.5 w-3.5 text-brand" /> {spec.label}
                              </div>
                              <div className="mt-1 text-sm font-bold text-ink">{spec.value}</div>
                            </div>
                          ))}
                        </div>

                        <div className="mt-5">
                          <p className="field-label">Available configurations</p>
                          <div className="flex flex-wrap gap-1.5">
                            {product.configurations.map((config) => (
                              <span key={config.id} className="rounded-lg border border-line bg-elevated/50 px-2.5 py-1.5 text-[11px] font-semibold text-muted">
                                {config.name} · {config.cpuCores} vCPU · {mbToGb(config.memoryMb)} GB
                              </span>
                            ))}
                          </div>
                        </div>

                        <ul className="mt-5 grid gap-2 sm:grid-cols-2">
                          {product.features.map((feature) => (
                            <li key={feature} className="flex items-start gap-2 text-[13px] leading-relaxed text-muted">
                              <Check className="mt-0.5 h-3.5 w-3.5 shrink-0 text-brand" strokeWidth={2.5} />
                              {feature}
                            </li>
                          ))}
                        </ul>

                        <div className="mt-6 flex flex-wrap items-center gap-x-4 gap-y-2 rounded-xl border border-line bg-elevated/40 px-3.5 py-3 text-[11px] text-muted">
                          {Object.entries(product.specs).slice(0, 4).map(([key, value]) => (
                            <span key={key}>
                              <span className="font-bold uppercase tracking-wider text-ink/70">{key.replace(/([A-Z])/g, ' $1')}:</span> {value}
                            </span>
                          ))}
                        </div>

                        <div className="mt-6 flex flex-col gap-2.5 sm:flex-row">
                          <Link href={`/checkout?product=${product.slug}`} className={buttonClass('primary', 'md', 'flex-1')}>
                            Configure &amp; buy
                            <ArrowRight className="h-4 w-4" />
                          </Link>
                          <Link href={`/pricing`} className={buttonClass('secondary', 'md')}>
                            See all options
                          </Link>
                        </div>
                      </SpotlightCard>
                    );
                  })}
                </Stagger>
              )}
            </section>
          );
        })}
        {products.length === 0 && (
          <div className="card-base">
            <EmptyState icon={Layers} title="No products published yet" description="An administrator needs to add products in the admin panel." />
          </div>
        )}
      </div>
    </div>
  );
}
