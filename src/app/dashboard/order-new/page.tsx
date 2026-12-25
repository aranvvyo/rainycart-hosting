import Link from 'next/link';
import type { Metadata } from 'next';
import { ArrowRight } from 'lucide-react';
import { CategoryIcon } from '@/components/category-icon';
import { Stagger } from '@/components/motion';
import { PageHeader } from '@/components/ui';
import { CATEGORIES, type ProductCategoryCode } from '@/lib/constants';
import { formatMoney, roundMoney } from '@/lib/format';
import { prisma } from '@/lib/prisma';
import { getEffectiveRates } from '@/lib/currency';
import { getViewer } from '@/lib/auth';
import type { CurrencyCode } from '@/lib/constants';

export const dynamic = 'force-dynamic';
export const metadata: Metadata = { title: 'Order New Service' };

export default async function OrderNewPage() {
  const viewer = await getViewer();
  const [products, ratesResult] = await Promise.all([
    prisma.product.findMany({ where: { isActive: true }, orderBy: [{ category: 'asc' }, { sortOrder: 'asc' }], include: { configurations: { orderBy: { sortOrder: 'asc' }, take: 1 } } }),
    getEffectiveRates(),
  ]);
  const currency = (viewer?.currency ?? 'USD') as CurrencyCode;
  const rate = ratesResult.rates[currency] || 1;

  return (
    <div>
      <PageHeader title="Order a new service" description="Pick a category and configure the exact CPU, RAM, storage, location and operating system you need. Totals update instantly and you can pay by wallet, UPI or crypto." />
      <div className="mb-8 grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
        {(Object.keys(CATEGORIES) as ProductCategoryCode[]).map((code) => (
          <Link key={code} href={`/pricing?category=${code}`} className="group card-base flex items-start gap-3 p-4 transition hover:-translate-y-0.5 hover:border-brand/40">
            <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl border border-brand/20 bg-brand-soft text-brand"><CategoryIcon category={code} className="h-5 w-5" /></span>
            <span className="min-w-0"><span className="block text-sm font-bold text-ink">{CATEGORIES[code].label}</span><span className="mt-0.5 line-clamp-2 block text-[11px] leading-relaxed text-muted">{CATEGORIES[code].description}</span></span>
          </Link>
        ))}
      </div>

      <h2 className="mb-4 font-display text-lg font-bold tracking-tight text-ink">Available plans</h2>
      {products.length === 0 ? (
        <p className="card-base p-8 text-center text-sm text-muted">No products are available right now.</p>
      ) : (
        <Stagger className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3" gap={60}>
          {products.map((product) => {
            const cheapest = product.configurations[0];
            const priceUsd = Number(product.basePriceUsd) + Number(cheapest?.priceDeltaUsd ?? 0);
            const isGame = product.category === 'GAME_SERVER' || product.category === 'MINECRAFT';
            return (
              <Link key={product.id} href={`/checkout?product=${product.slug}`} data-stagger className="group card-base flex flex-col p-5 transition hover:-translate-y-0.5 hover:border-brand/40 hover:shadow-lift">
                <div className="flex items-start justify-between gap-3">
                  <span className="flex h-10 w-10 items-center justify-center rounded-xl border border-brand/20 bg-brand-soft text-brand"><CategoryIcon category={product.category} className="h-5 w-5" /></span>
                  <span className="text-[10px] font-bold uppercase tracking-wider text-muted">{CATEGORIES[product.category as ProductCategoryCode]?.short ?? product.category}</span>
                </div>
                <h3 className="mt-4 font-display text-base font-bold text-ink">{product.name}</h3>
                <p className="mt-1.5 flex-1 text-xs leading-relaxed text-muted">{product.tagline || product.description?.slice(0, 110)}</p>
                <div className="mt-4 flex items-end justify-between gap-3 border-t border-line pt-3.5">
                  <div><p className="text-[10px] text-muted">Starting from</p><p className="font-display text-lg font-extrabold tracking-tight text-ink">{formatMoney(roundMoney(priceUsd * rate), currency)}<span className="text-[11px] font-normal text-muted">/mo</span></p></div>
                  <span className="inline-flex items-center gap-1 text-xs font-bold text-brand">Configure <ArrowRight className="h-3.5 w-3.5 transition group-hover:translate-x-0.5" /></span>
                </div>
                {isGame && !product.pterodactylPanelId && <p className="mt-2 text-[10px] font-semibold text-warning">Setup pending</p>}
              </Link>
            );
          })}
        </Stagger>
      )}
    </div>
  );
}
