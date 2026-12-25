import type { Metadata } from 'next';
import { BadgeCheck, CreditCard, Globe2, ShieldCheck } from 'lucide-react';
import { PricingExplorer } from '@/components/pricing-explorer';
import { SectionHeading } from '@/components/ui';
import { BILLING_CYCLE_CODES, type BillingCycleCode } from '@/lib/constants';
import { getCatalogProducts } from '@/lib/catalog';
import { getTaxPercent } from '@/lib/settings';

export const dynamic = 'force-dynamic';
export const metadata: Metadata = {
  title: 'Pricing & Plans',
  description: 'Compare RainyCart VPS, RDP, dedicated and game server plans. Switch currencies, billing cycles, locations and add-ons.',
};

export default async function PricingPage({
  searchParams,
}: {
  searchParams: Promise<{ cycle?: string }>;
}) {
  const [products, taxPercent, params] = await Promise.all([getCatalogProducts(), getTaxPercent(), searchParams]);
  const requested = (params.cycle ?? '').toUpperCase() as BillingCycleCode;
  const initialCycle: BillingCycleCode = BILLING_CYCLE_CODES.includes(requested) ? requested : 'MONTHLY';

  return (
    <div className="pb-6 pt-12 sm:pt-16">
      <div className="container-x">
        <div className="relative mb-10 overflow-hidden rounded-[28px] border border-line bg-card px-6 py-10 shadow-soft sm:px-10 sm:py-12">
          <div className="pointer-events-none absolute inset-0" aria-hidden="true">
            <div className="grid-pattern absolute inset-0 opacity-50" />
            <div className="absolute -right-20 -top-28 h-72 w-72 rounded-full bg-brand/20 blur-[90px]" />
          </div>
          <div className="relative">
            <div className="eyebrow mb-3"><span className="eyebrow-dot" /> Pricing &amp; plans</div>
            <h1 className="max-w-3xl text-balance font-display text-4xl font-extrabold leading-[1.05] tracking-[-0.045em] text-ink sm:text-5xl">
              Honest prices. <span className="text-gradient-brand">No surprises at checkout.</span>
            </h1>
            <p className="mt-5 max-w-2xl text-[15px] leading-relaxed text-muted sm:text-base">
              Choose monthly, quarterly, semiannual or annual billing. Configure resources, location, operating system and add-ons right on this page. The server recalculates every total before you pay.
            </p>
            <div className="mt-7 flex flex-wrap gap-x-6 gap-y-2.5 text-[13px] font-medium text-muted">
              <span className="inline-flex items-center gap-2"><ShieldCheck className="h-4 w-4 text-brand" /> Server-verified pricing</span>
              <span className="inline-flex items-center gap-2"><Globe2 className="h-4 w-4 text-brand" /> Five display currencies</span>
              <span className="inline-flex items-center gap-2"><CreditCard className="h-4 w-4 text-brand" /> UPI, crypto &amp; wallet</span>
              <span className="inline-flex items-center gap-2"><BadgeCheck className="h-4 w-4 text-brand" /> Invoices keep the order currency</span>
            </div>
          </div>
        </div>

        <SectionHeading
          align="left"
          eyebrow="All plans"
          title="Compare and configure"
          description="Expand a plan to compare resource configurations and add optional extras. Your choices carry into checkout."
          className="mb-8 max-w-2xl"
        />
        <PricingExplorer products={products} initialCycle={initialCycle} taxPercent={taxPercent} />

        <div className="mt-12 grid gap-4 rounded-2xl border border-line bg-card p-6 text-sm leading-relaxed text-muted shadow-soft sm:grid-cols-3 sm:p-7">
          <div>
            <h3 className="font-bold text-ink">How billing cycles work</h3>
            <p className="mt-1.5 text-[13px]">Quarterly, semiannual and annual plans are charged once for the full period. The discount is shown in the quote and stored on the order.</p>
          </div>
          <div>
            <h3 className="font-bold text-ink">How currencies work</h3>
            <p className="mt-1.5 text-[13px]">Base prices are stored in USD. Display prices use live exchange rates plus the configured margin. Every order records the rate that was applied.</p>
          </div>
          <div>
            <h3 className="font-bold text-ink">How payment settlement works</h3>
            <p className="mt-1.5 text-[13px]">FamGateway settles UPI payments in INR. NOWPayments invoices settle in USD. Checkout always shows the settlement currency and amount before you confirm.</p>
          </div>
        </div>
      </div>
    </div>
  );
}
