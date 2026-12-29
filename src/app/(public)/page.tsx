import Link from 'next/link';
import type { Metadata } from 'next';
import {
  ArrowRight,
  ArrowUpRight,
  BarChart3,
  CheckCircle2,
  ChevronDown,
  CreditCard,
  Globe2,
  Headphones,
  LifeBuoy,
  LockKeyhole,
  MessageSquareQuote,
  Rocket,
  Server,
  ShieldCheck,
  Wallet,
  Zap,
} from 'lucide-react';
import { FeaturedPlans } from '@/components/featured-plans';
import { Stagger, CountUp, Magnetic } from '@/components/motion';
import { CategoryIcon } from '@/components/category-icon';
import { Badge, ButtonLink, SectionHeading, buttonClass } from '@/components/ui';
import { CATEGORIES, type ProductCategoryCode } from '@/lib/constants';
import { getCatalogProducts, getStorefrontSummary, getTestimonials } from '@/lib/catalog';
import { getEffectiveRates } from '@/lib/currency';
import { getHomepageContent } from '@/lib/homepage-server';

export const dynamic = 'force-dynamic';

export async function generateMetadata(): Promise<Metadata> {
  const content = await getHomepageContent();
  return { title: { absolute: content.seoTitle }, description: content.seoDescription };
}

const WHY = [
  {
    icon: Server,
    title: 'One control panel for every service',
    text: 'View status, renewals and service details in one dashboard. Available actions depend on the real backend and provider for each service, so you never see a button that does nothing.',
  },
  {
    icon: ShieldCheck,
    title: 'Payments verified on the server',
    text: 'UPI, crypto, wallet and card-style gateway attempts are checked by our server or the provider before fulfillment starts. A browser redirect alone never activates a service.',
  },
  {
    icon: Globe2,
    title: 'Five currencies, honest prices',
    text: 'Browse in USD, EUR, INR, PKR or BDT. Prices are stored in USD, the applied exchange rate is saved on every order, and invoices keep their original currency.',
  },
  {
    icon: BarChart3,
    title: 'Real data, never decoration',
    text: 'Usage charts and service states come from your connected provider. When a provider is unreachable, the dashboard says so instead of drawing invented numbers.',
  },
  {
    icon: Wallet,
    title: 'Billing that fits your workflow',
    text: 'Monthly to annual billing, coupons, wallet balance through a double-entry ledger, automatic invoices and renewal reminders. Wallet payments settle instantly.',
  },
  {
    icon: LifeBuoy,
    title: 'Support that reads the logs',
    text: 'Open a ticket from your dashboard and our team replies in the same thread. Order updates, payment confirmations and replies appear in your notification centre.',
  },
];

const STEPS = [
  { title: 'Choose a hosting plan', text: 'Compare real products, specifications and locations. Pick the billing cycle and options that match your workload.', icon: Rocket },
  { title: 'Place an order', text: 'Your order and invoice are created with a fixed currency and amount. You can review every line before payment.', icon: CreditCard },
  { title: 'Complete payment', text: 'Pay from your wallet, UPI in INR, or crypto. Payment status is verified on our server before anything activates.', icon: LockKeyhole },
  { title: 'Track order progress', text: 'Follow the order queue and read the latest update from our team. Notifications keep you informed at each step.', icon: BarChart3 },
  { title: 'Manage the service', text: 'Open My Services to see real status, renewal dates and the actions your service actually supports.', icon: Zap },
];

const FAQS = [
  {
    q: 'How fast is my service ready after payment?',
    a: 'Automated game services are normally created within seconds of a verified payment. VPS, RDP and dedicated services are set up by our team after payment; the status in My Services changes as soon as your service details are added.',
  },
  {
    q: 'Which payment methods can I use?',
    a: 'Checkout shows the methods that are enabled for this store: wallet balance, UPI in INR and cryptocurrency. Each method shows its settlement currency before you confirm. A method can be temporarily unavailable for maintenance; existing invoices are not affected.',
  },
  {
    q: 'Why can the settlement currency differ from my display currency?',
    a: 'You can browse in five currencies, but payment providers settle in specific currencies. The checkout shows the exact settlement amount and conversion rate before you pay; your invoice keeps the currency you chose.',
  },
  {
    q: 'What happens after I create an invoice?',
    a: 'The invoice page shows the invoice number, order reference, total, payment method, status and expiry. When the provider returns a QR code or payment address, it appears in the payment section with copy buttons. A confirmation sound and highlight help you find it; you can turn the sound off.',
  },
  {
    q: 'Can I upgrade, reinstall or cancel a service?',
    a: 'Each service page shows only the actions supported by its backend. Cancellation requests are reviewed by our billing team. Suspended accounts and banned accounts cannot place orders or use service actions.',
  },
  {
    q: 'How do refunds work?',
    a: 'Refund eligibility depends on the product and the remaining billing period. Open a support ticket from your dashboard and our billing team will review it. Approved refunds are processed to your Swappy wallet or the original method where supported.',
  },
];

export default async function HomePage() {
  const [summary, products, testimonials, content, ratesResult] = await Promise.all([
    getStorefrontSummary(),
    getCatalogProducts(),
    getTestimonials(),
    getHomepageContent(),
    getEffectiveRates(),
  ]);
  const featured = (summary.featured.length > 0 ? summary.featured : products.slice(0, 3)).slice(0, 6);
  const listing = featured.length > 0 ? featured : products.slice(0, 6);
  const inrRate = ratesResult.rates.INR || 0;
  const hasLiveStats = summary.productCount > 0 || summary.locationCount > 0;
  const categoryCounts = new Map<string, number>();
  for (const product of products) {
    categoryCounts.set(product.category, (categoryCounts.get(product.category) ?? 0) + 1);
  }
  const availableCategories = (Object.entries(CATEGORIES) as [ProductCategoryCode, (typeof CATEGORIES)[ProductCategoryCode]][]).filter(([key]) => (categoryCounts.get(key) ?? 0) > 0);

  const structuredData = {
    '@context': 'https://schema.org',
    '@type': 'Organization',
    name: 'Swappy Hosting',
    description: 'VPS, Windows RDP, dedicated and game server hosting with local currency checkout.',
    url: process.env.APP_URL || 'http://localhost:3000',
  };

  return (
    <>
      <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: JSON.stringify(structuredData) }} />

      {content.announcement && (
        <div className="border-b border-brand/20 bg-brand-soft/70">
          <div className="container-x flex items-center justify-center gap-2 py-2.5 text-center text-xs font-semibold text-ink">
            <span className="h-1.5 w-1.5 rounded-full bg-brand" />
            {content.announcementHref ? (
              <Link href={content.announcementHref} className="underline-offset-2 hover:underline">{content.announcement} →</Link>
            ) : (
              <span>{content.announcement}</span>
            )}
          </div>
        </div>
      )}

      {/* ---------------------------------- HERO ---------------------------------- */}
      <section className="relative overflow-hidden border-b border-line pb-16 pt-12 sm:pb-24 sm:pt-16 lg:pb-28 lg:pt-20">
        <div className="pointer-events-none absolute inset-0 grid-pattern opacity-60" aria-hidden="true" />
        <div className="pointer-events-none absolute inset-x-0 top-0 h-72 bg-gradient-to-b from-brand-soft/50 to-transparent" aria-hidden="true" />
        <div className="container-x relative grid items-center gap-12 lg:grid-cols-[1.02fr_1fr] lg:gap-10">
          <Stagger className="relative z-10" y={18} gap={80} duration={700}>
            <div data-stagger>
              <span className="inline-flex items-center gap-2 rounded-full border border-brand/25 bg-card/80 py-1.5 pl-2.5 pr-3.5 text-xs font-semibold text-ink shadow-soft">
                <span className="h-1.5 w-1.5 rounded-full bg-brand" />
                {content.heroEyebrow}
                <ArrowRight className="h-3.5 w-3.5 text-brand" />
              </span>
            </div>
            <h1 data-stagger className="mt-6 text-balance font-display text-[40px] font-extrabold leading-[1.04] tracking-[-0.045em] text-ink sm:text-6xl lg:text-[64px]">
              {content.heroTitle}
              <br />
              <span className="text-gradient-brand">{content.heroHighlight}</span>
            </h1>
            <p data-stagger className="mt-6 max-w-xl text-base leading-relaxed text-muted sm:text-lg">
              {content.heroDescription}
            </p>
            <div data-stagger className="mt-8 flex flex-col gap-3 sm:flex-row">
              <Magnetic className="w-full sm:w-auto">
                <ButtonLink href="/pricing" size="lg" className="group min-h-[48px] w-full sm:w-auto">
                  Explore Plans
                  <ArrowRight className="h-4 w-4 transition-transform group-hover:translate-x-0.5" />
                </ButtonLink>
              </Magnetic>
              <ButtonLink href="/products" size="lg" variant="secondary" className="min-h-[48px]">
                View Services
              </ButtonLink>
            </div>
            <div data-stagger className="mt-8 flex flex-wrap gap-x-5 gap-y-2.5 text-[13px] font-medium text-muted">
              {['No hidden setup fees', 'UPI, crypto & wallet', '5 local currencies', 'Ticket support'].map((item) => (
                <span key={item} className="inline-flex items-center gap-1.5">
                  <CheckCircle2 className="h-4 w-4 text-brand" strokeWidth={2.2} />
                  {item}
                </span>
              ))}
            </div>
          </Stagger>

          {/* Hosting control panel visual built from theme tokens */}
          <div className="relative">
            <div className="relative overflow-hidden rounded-[28px] border border-line bg-card p-2 shadow-lift">
              <div className="rounded-[22px] border border-line bg-surface p-4 sm:p-5">
                <div className="flex items-center justify-between gap-3 border-b border-line pb-3">
                  <div className="flex items-center gap-1.5">
                    <span className="h-2.5 w-2.5 rounded-full bg-danger/70" />
                    <span className="h-2.5 w-2.5 rounded-full bg-warning/70" />
                    <span className="h-2.5 w-2.5 rounded-full bg-brand/70" />
                  </div>
                  <span className="rounded-full border border-line bg-card px-2.5 py-1 text-[10px] font-bold uppercase tracking-wider text-muted">Interface preview</span>
                </div>
                <div className="mt-4 grid gap-3 sm:grid-cols-[1.1fr_0.9fr]">
                  <div className="rounded-2xl border border-line bg-card p-4">
                    <p className="text-[10px] font-bold uppercase tracking-[0.16em] text-muted">Hosting catalog</p>
                    <p className="mt-1 font-display text-3xl font-extrabold tracking-[-0.04em] text-ink">{summary.productCount}</p>
                    <p className="text-xs text-muted">active product{summary.productCount === 1 ? '' : 's'} ready to configure</p>
                    <div className="mt-4 flex h-20 items-end gap-1.5" aria-hidden="true">
                      {[38, 52, 44, 66, 58, 74, 62, 82, 70, 88].map((height, index) => (
                        <span key={index} className="flex-1 rounded-t-md bg-brand/25" style={{ height: `${height}%` }} />
                      ))}
                    </div>
                    <p className="mt-2 text-[10px] text-muted">Decorative chart — live metrics come from your connected provider.</p>
                  </div>
                  <div className="space-y-3">
                    <div className="rounded-2xl border border-line bg-card p-3.5">
                      <div className="flex items-center justify-between text-[11px] font-bold text-ink"><span>Service status</span><span className="rounded-full bg-brand-soft px-2 py-0.5 text-[9px] font-extrabold uppercase tracking-wider text-brand">Live from DB</span></div>
                      <div className="mt-2.5 space-y-2 text-[11px] text-muted">
                        <p className="flex items-center justify-between gap-2"><span>Catalog variants</span><strong className="text-ink">{summary.planVariants}</strong></p>
                        <p className="flex items-center justify-between gap-2"><span>Configured regions</span><strong className="text-ink">{summary.locationCount}</strong></p>
                        <p className="flex items-center justify-between gap-2"><span>Currencies</span><strong className="text-ink">{summary.currencyCount}</strong></p>
                      </div>
                    </div>
                    <div className="rounded-2xl border border-line bg-card p-3.5">
                      <p className="text-[10px] font-bold uppercase tracking-[0.16em] text-muted">Checkout</p>
                      <div className="mt-2 flex flex-wrap gap-1.5 text-[10px] font-bold text-muted">
                        <span className="rounded-lg border border-line bg-elevated px-2 py-1">UPI · INR</span>
                        <span className="rounded-lg border border-line bg-elevated px-2 py-1">Crypto</span>
                        <span className="rounded-lg border border-line bg-elevated px-2 py-1">Wallet</span>
                      </div>
                    </div>
                  </div>
                </div>
                <div className="mt-3 flex flex-wrap items-center justify-between gap-2 rounded-xl border border-line bg-card px-3.5 py-2.5 text-[11px] text-muted">
                  <span className="inline-flex items-center gap-1.5"><ShieldCheck className="h-3.5 w-3.5 text-brand" /> Server-verified payments</span>
                  <Link href="/pricing" className="inline-flex items-center gap-1 font-bold text-brand hover:underline">Browse plans <ArrowUpRight className="h-3 w-3" /></Link>
                </div>
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* ------------------------------ TRUST STRIP ------------------------------- */}
      <section className="border-b border-line bg-surface/50">
        <div className="container-x grid grid-cols-2 gap-4 py-6 sm:grid-cols-4 sm:py-7">
          {[
            { icon: Zap, title: 'Fast activation', text: 'Automated services after verified payment' },
            { icon: ShieldCheck, title: 'Secure billing', text: 'Server-side price and payment checks' },
            { icon: Globe2, title: `${summary.locationCount || 'Multiple'} region${summary.locationCount === 1 ? '' : 's'}`, text: 'Configured across the product catalog' },
            { icon: CreditCard, title: 'Local checkout', text: 'INR UPI, crypto and wallet' },
          ].map((item) => (
            <div key={item.title} className="flex items-center gap-3">
              <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl border border-line bg-card text-brand">
                <item.icon className="h-[18px] w-[18px]" strokeWidth={1.9} />
              </span>
              <div className="min-w-0">
                <p className="truncate text-sm font-bold tracking-tight text-ink">{item.title}</p>
                <p className="truncate text-xs text-muted">{item.text}</p>
              </div>
            </div>
          ))}
        </div>
      </section>

      {/* ------------------------------- CATEGORIES ------------------------------- */}
      <section className="container-x py-20 sm:py-24" id="products">
        <SectionHeading
          eyebrow="Service categories"
          title="Every workload. One home."
          description="Pick the product that matches your project. Every plan can be configured with its own resources, location, operating system and add-ons."
        />
        {availableCategories.length === 0 ? (
          <div className="mt-10 rounded-2xl border border-dashed border-line bg-card p-10 text-center">
            <Server className="mx-auto h-7 w-7 text-muted/60" />
            <p className="mt-3 font-display text-lg font-bold text-ink">The catalog is being prepared</p>
            <p className="mx-auto mt-1 max-w-md text-sm leading-relaxed text-muted">Products appear here from the live database as soon as an administrator publishes them. You can check the pricing page or open a support ticket for help choosing a plan.</p>
            <ButtonLink href="/pricing" size="md" variant="secondary" className="mt-5">Open pricing</ButtonLink>
          </div>
        ) : (
          <Stagger className="mt-10 grid gap-5 sm:grid-cols-2 lg:grid-cols-3" gap={65}>
            {availableCategories.map(([key, meta], index) => {
              const count = categoryCounts.get(key) ?? 0;
              const wide = index === 0;
              return (
                <Link
                  key={key}
                  href={`/products#${key.toLowerCase()}`}
                  data-stagger
                  className={`group relative overflow-hidden rounded-2xl border border-line bg-card p-6 shadow-soft transition-all duration-300 hover:-translate-y-1 hover:border-brand/40 hover:shadow-lift ${wide ? 'lg:col-span-2' : ''}`}
                >
                  <div className={`pointer-events-none absolute inset-0 bg-gradient-to-br ${meta.accent} opacity-60`} aria-hidden="true" />
                  <div className="relative flex items-start justify-between gap-4">
                    <span className="flex h-11 w-11 items-center justify-center rounded-xl border border-brand/20 bg-brand-soft text-brand transition-transform duration-300 group-hover:scale-105">
                      <CategoryIcon category={key} className="h-5 w-5" />
                    </span>
                    <span className="inline-flex items-center gap-1 text-xs font-bold text-muted transition-colors group-hover:text-brand">
                      {count} {count === 1 ? 'plan' : 'plans'}
                      <ArrowUpRight className="h-3.5 w-3.5" />
                    </span>
                  </div>
                  <h3 className="relative mt-5 font-display text-xl font-bold tracking-tight text-ink">{meta.label}</h3>
                  <p className="relative mt-2 max-w-lg text-sm leading-relaxed text-muted">{meta.description}</p>
                </Link>
              );
            })}
          </Stagger>
        )}
      </section>

      {/* ----------------------------------- WHY ---------------------------------- */}
      <section className="border-y border-line bg-surface/50 py-20 sm:py-24" id="why">
        <div className="container-x">
          <SectionHeading
            eyebrow="Why choose Swappy Hosting"
            title="Hosting built with engineering discipline"
            description="Every capability below is part of the platform. Configure, pay and manage your services from one account without invented claims."
          />
          <Stagger className="mt-10 grid gap-5 sm:grid-cols-2 lg:grid-cols-3" gap={70}>
            {WHY.map((item) => (
              <div key={item.title} data-stagger className="group card-base p-6 transition-all duration-300 hover:-translate-y-1 hover:border-brand/35 hover:shadow-lift">
                <span className="flex h-11 w-11 items-center justify-center rounded-xl border border-brand/20 bg-brand-soft text-brand transition-transform duration-300 group-hover:scale-105">
                  <item.icon className="h-5 w-5" strokeWidth={1.9} />
                </span>
                <h3 className="mt-5 font-display text-lg font-bold tracking-tight text-ink">{item.title}</h3>
                <p className="mt-2 text-sm leading-relaxed text-muted">{item.text}</p>
              </div>
            ))}
          </Stagger>
        </div>
      </section>

      {/* ------------------------------- HOW IT WORKS ------------------------------ */}
      <section className="container-x py-20 sm:py-24" id="how-it-works">
        <SectionHeading
          eyebrow="How it works"
          title="From plan to live service in five clear steps"
          description="No hidden steps. Each stage shows its real state in your customer portal."
        />
        <Stagger className="mt-10 grid gap-5 sm:grid-cols-2 lg:grid-cols-5" gap={60}>
          {STEPS.map((step, index) => (
            <div key={step.title} data-stagger className="card-base relative flex flex-col p-5">
              <div className="flex items-center justify-between">
                <span className="flex h-10 w-10 items-center justify-center rounded-xl border border-brand/20 bg-brand-soft text-brand"><step.icon className="h-[18px] w-[18px]" /></span>
                <span className="font-mono text-[11px] font-bold text-muted">0{index + 1}</span>
              </div>
              <h3 className="mt-4 font-display text-base font-bold tracking-tight text-ink">{step.title}</h3>
              <p className="mt-1.5 text-xs leading-relaxed text-muted">{step.text}</p>
            </div>
          ))}
        </Stagger>
        <div className="mt-8 flex flex-col gap-3 rounded-2xl border border-line bg-card p-5 shadow-soft sm:flex-row sm:items-center sm:justify-between">
          <p className="text-sm text-muted">Ready to see real prices and specifications? Compare every active product in your currency.</p>
          <ButtonLink href="/pricing" size="md" className="shrink-0">Explore Plans <ArrowRight className="h-4 w-4" /></ButtonLink>
        </div>
      </section>

      {/* ----------------------------- PRICING & PLANS ---------------------------- */}
      <section className="border-y border-line bg-surface/50 py-20 sm:py-24" id="pricing">
        <div className="container-x">
          <div className="flex flex-col gap-5 sm:flex-row sm:items-end sm:justify-between">
            <SectionHeading
              align="left"
              eyebrow="Pricing and plans"
              title="Real plans, real prices, clear specifications"
              description="Prices come from the live catalog. Switch the display currency in the header to see INR or any supported currency."
              className="max-w-xl"
            />
            <Link href="/pricing" className={buttonClass('secondary', 'md', 'min-h-[44px] w-fit shrink-0')}>
              Compare all plans <ArrowRight className="h-4 w-4" />
            </Link>
          </div>
          {listing.length === 0 ? (
            <div className="mt-10 rounded-2xl border border-dashed border-line bg-card p-10 text-center">
              <p className="font-display text-lg font-bold text-ink">No plans are published yet</p>
              <p className="mx-auto mt-1 max-w-md text-sm text-muted">When an administrator adds active products, their real prices and specifications appear here.</p>
              <ButtonLink href="/dashboard/tickets/new" size="md" variant="secondary" className="mt-5">Ask support for a plan</ButtonLink>
            </div>
          ) : (
            <>
              <Stagger className="mt-10" gap={90}>
                <FeaturedPlans products={listing.slice(0, 3)} inrRate={inrRate} />
              </Stagger>
              {listing.length > 3 && (
                <div className="mt-8 flex justify-center">
                  <Link href="/products" className={buttonClass('secondary', 'md', 'min-h-[44px]')}>
                    View all {products.length} product{products.length === 1 ? '' : 's'} <ArrowRight className="h-4 w-4" />
                  </Link>
                </div>
              )}
            </>
          )}
          <p className="mt-6 text-center text-xs text-muted">Prices reflect current estimated exchange rates. Final currency totals are confirmed at checkout. Availability follows each product&apos;s live catalog status.</p>
        </div>
      </section>

      {/* ------------------------------ TRUST & SUPPORT ---------------------------- */}
      <section className="container-x py-20 sm:py-24" id="support">
        <div className="grid gap-10 lg:grid-cols-[1.05fr_0.95fr] lg:items-center">
          <div>
            <SectionHeading
              align="left"
              eyebrow="Trust and support"
              title="Help when you need it, from the team that runs the platform"
              description="We do not publish invented uptime numbers or certifications. Here is what the platform actually provides."
            />
            <div className="mt-8 grid gap-3 sm:grid-cols-2">
              {[
                { title: 'Support tickets', text: 'Open a ticket from your dashboard. Every reply stays in the same thread.', href: '/dashboard/tickets', cta: 'Open a ticket' },
                { title: 'Billing transparency', text: 'Invoices keep their original currency. Refunds are reviewed by our billing team.', href: '/legal/refunds', cta: 'Read refund policy' },
                { title: 'Account security', text: 'Two-factor authentication, session management and email verification are built in.', href: '/dashboard/security', cta: 'Review security' },
                { title: 'Terms and privacy', text: 'Read the rules that apply to every service and how we handle your data.', href: '/legal/terms', cta: 'Read the terms' },
              ].map((item) => (
                <Link key={item.title} href={item.href} className="card-base group p-4 transition hover:border-brand/40">
                  <p className="text-sm font-bold text-ink">{item.title}</p>
                  <p className="mt-1 text-xs leading-relaxed text-muted">{item.text}</p>
                  <span className="mt-2.5 inline-flex items-center gap-1 text-[11px] font-bold text-brand">{item.cta} <ArrowUpRight className="h-3 w-3" /></span>
                </Link>
              ))}
            </div>
            <div className="mt-5 flex flex-wrap items-center gap-3 text-xs text-muted">
              <Headphones className="h-4 w-4 text-brand" />
              Pre-sales question? Email <a href={`mailto:${content.contactEmail}`} className="font-bold text-ink underline underline-offset-2 hover:text-brand">{content.contactEmail}</a> or <Link href="/dashboard/tickets/new" className="font-bold text-brand underline underline-offset-2">open a support ticket</Link>.
            </div>
          </div>

          <div className="card-base p-5 sm:p-6">
            <div className="flex items-center justify-between gap-3">
              <h3 className="font-display text-base font-bold text-ink">Catalog at a glance</h3>
              <Badge variant="outline">Live from the database</Badge>
            </div>
            {hasLiveStats ? (
              <div className="mt-5 grid grid-cols-2 gap-4">
                {[
                  { value: summary.productCount, label: 'Active products' },
                  { value: summary.planVariants, label: 'Resource configurations' },
                  { value: summary.locationCount, label: 'Configured regions' },
                  { value: summary.currencyCount, label: 'Checkout currencies' },
                ].map((stat) => (
                  <div key={stat.label} className="rounded-2xl border border-line bg-elevated/40 p-4">
                    <CountUp value={stat.value} className="font-display text-3xl font-extrabold tracking-[-0.04em] text-ink" />
                    <p className="mt-1 text-xs leading-relaxed text-muted">{stat.label}</p>
                  </div>
                ))}
              </div>
            ) : (
              <p className="mt-4 rounded-xl border border-dashed border-line px-4 py-6 text-center text-xs text-muted">Catalog statistics appear when products are published.</p>
            )}
            <div className="mt-5 rounded-2xl border border-line bg-surface/60 p-4">
              <p className="text-[10px] font-bold uppercase tracking-[0.16em] text-muted">Configured locations</p>
              {summary.locations.length > 0 ? (
                <div className="mt-2.5 flex flex-wrap gap-2">
                  {summary.locations.slice(0, 12).map((location) => (
                    <span key={location} className="rounded-lg border border-line bg-card px-2.5 py-1.5 text-[11px] font-semibold text-ink">{location}</span>
                  ))}
                </div>
              ) : (
                <p className="mt-1.5 text-xs text-muted">No locations are published yet. Exact locations are shown when you configure a product.</p>
              )}
            </div>
            <div className="mt-4 flex flex-wrap gap-2">
              <ButtonLink href="/dashboard/tickets/new" size="md" className="min-h-[44px]"><LifeBuoy className="h-4 w-4" /> Open a support ticket</ButtonLink>
              <ButtonLink href="/register" size="md" variant="secondary" className="min-h-[44px]">Create an account</ButtonLink>
            </div>
          </div>
        </div>
      </section>

      {/* ------------------------------- TESTIMONIALS ------------------------------ */}
      {testimonials.length > 0 && (
        <section className="border-y border-line bg-surface/50 py-20 sm:py-24" id="testimonials">
          <div className="container-x">
            <SectionHeading eyebrow="Customer stories" title="Real feedback from real customers" description="We publish a testimonial only when a customer agrees to share it." />
            <Stagger className="mt-10 grid gap-5 md:grid-cols-2 lg:grid-cols-3" gap={80}>
              {testimonials.map((testimonial, index) => (
                <figure key={`${testimonial.name}-${index}`} data-stagger className="card-base flex flex-col p-6">
                  <MessageSquareQuote className="h-6 w-6 text-brand" />
                  <blockquote className="mt-4 flex-1 text-[15px] leading-relaxed text-ink">“{testimonial.quote}”</blockquote>
                  <figcaption className="mt-5 border-t border-line pt-4">
                    <div className="text-sm font-bold text-ink">{testimonial.name}</div>
                    <div className="text-xs text-muted">{testimonial.role}</div>
                  </figcaption>
                </figure>
              ))}
            </Stagger>
          </div>
        </section>
      )}

      {/* ----------------------------------- FAQ ---------------------------------- */}
      <section className="container-x py-20 sm:py-24" id="faq">
        <div className="grid gap-10 lg:grid-cols-[0.8fr_1.2fr] lg:gap-16">
          <div>
            <SectionHeading
              align="left"
              eyebrow="FAQ"
              title="Questions, answered plainly."
              description="Still unsure about something? Open a support ticket from your dashboard after signing in, or contact us before you buy."
            />
            <div className="mt-6 flex items-center gap-3 rounded-2xl border border-line bg-card p-4 shadow-soft">
              <span className="flex h-10 w-10 items-center justify-center rounded-xl bg-brand-soft text-brand"><Headphones className="h-5 w-5" /></span>
              <div>
                <p className="text-sm font-bold text-ink">Support that reads the logs</p>
                <p className="text-xs text-muted">Ticket replies come from the same team that runs the platform.</p>
              </div>
            </div>
          </div>
          <div className="space-y-3">
            {FAQS.map((faq, index) => (
              <details key={faq.q} className="group rounded-2xl border border-line bg-card shadow-soft transition-colors open:border-brand/35" open={index === 0}>
                <summary className="flex min-h-[52px] cursor-pointer items-center justify-between gap-4 px-5 py-4 sm:px-6 sm:py-5">
                  <span className="text-left text-[15px] font-bold tracking-tight text-ink">{faq.q}</span>
                  <ChevronDown className="h-4 w-4 shrink-0 text-muted transition-transform duration-300 group-open:rotate-180 group-open:text-brand" />
                </summary>
                <div className="px-5 pb-5 text-sm leading-relaxed text-muted sm:px-6 sm:pb-6">{faq.a}</div>
              </details>
            ))}
          </div>
        </div>
      </section>

      {/* ----------------------------------- CTA ---------------------------------- */}
      <section className="container-x pb-4">
        <div className="relative overflow-hidden rounded-[28px] border border-brand/25 bg-card px-6 py-12 text-center shadow-lift sm:px-12 sm:py-16">
          <div className="pointer-events-none absolute inset-0 bg-gradient-to-br from-brand/10 via-transparent to-brand/5" aria-hidden="true" />
          <div className="relative">
            <span className="eyebrow normal-case justify-center"><span className="eyebrow-dot" /> Ready when you are</span>
            <h2 className="mx-auto mt-4 max-w-2xl text-balance font-display text-3xl font-extrabold tracking-[-0.04em] text-ink sm:text-[42px]">
              Your next server is a few clicks away.
            </h2>
            <p className="mx-auto mt-4 max-w-xl text-balance text-[15px] leading-relaxed text-muted">
              Pick a plan, configure it your way and pay in the currency and method that suits you. Manage everything from your customer portal.
            </p>
            <div className="mt-8 flex flex-col justify-center gap-3 sm:flex-row">
              <ButtonLink href="/pricing" size="lg" className="min-h-[48px]">
                <CreditCard className="h-4 w-4" /> Explore Plans
              </ButtonLink>
              <ButtonLink href="/register" size="lg" variant="secondary" className="min-h-[48px]">
                Create free account
              </ButtonLink>
            </div>
          </div>
        </div>
      </section>
    </>
  );
}
