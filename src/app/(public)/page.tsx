import Link from 'next/link';
import {
  ArrowRight,
  ArrowUpRight,
  BarChart3,
  CheckCircle2,
  ChevronDown,
  CreditCard,
  Globe2,
  Headphones,
  MessageSquareQuote,
  Rocket,
  ShieldCheck,
  Sparkles,
  Timer,
  Wallet,
  Zap,
} from 'lucide-react';
import { HeroArt } from '@/components/home/hero-art';
import { FeaturedPlans } from '@/components/featured-plans';
import { Stagger, CountUp } from '@/components/motion';
import { CategoryIcon } from '@/components/category-icon';
import { Badge, ButtonLink, EmptyState, SectionHeading, buttonClass } from '@/components/ui';
import { CATEGORIES, type ProductCategoryCode } from '@/lib/constants';
import { getCatalogProducts, getStorefrontSummary, getTestimonials } from '@/lib/catalog';

export const dynamic = 'force-dynamic';

const WHY = [
  {
    icon: Zap,
    title: 'Provisioning that does not sleep',
    text: 'Game server orders deploy your Pterodactyl user and server instantly. Automated safeguards ensure you are never billed twice or given duplicate instances if a connection drops.',
  },
  {
    icon: ShieldCheck,
    title: 'Payments verified on the server',
    text: 'UPI and crypto transactions are verified securely on our servers before fulfillment begins. Services only activate once funds are fully confirmed.',
  },
  {
    icon: Globe2,
    title: 'Five currencies, one honest price',
    text: 'Browse in USD, EUR, INR, PKR or BDT. Prices are stored in USD, the applied rate is saved on every order, and invoices keep their original transaction currency.',
  },
  {
    icon: BarChart3,
    title: 'Real metrics, not decoration',
    text: 'CPU, memory, disk and network charts read from the Pterodactyl Client API. When the panel cannot be reached, the dashboard says so instead of drawing fake numbers.',
  },
  {
    icon: Wallet,
    title: 'Billing that fits your workflow',
    text: 'Monthly to annual billing, coupons, wallet balance, automatic invoices and renewal reminders. Wallet payments process instantly and reliably.',
  },
  {
    icon: Rocket,
    title: 'Built for resellers too',
    text: 'Approved resellers get wholesale pricing, a scoped API, rate limits and a separate dashboard. Master supplier and panel keys never leave the server.',
  },
];

const FAQS = [
  {
    q: 'How fast is my server ready after payment?',
    a: 'Game servers on a connected Pterodactyl panel are normally created within seconds of a verified payment. VPS, RDP and dedicated servers are provisioned manually by our team after payment; you will see the status change in My Services as soon as the server details are added.',
  },
  {
    q: 'Which payment methods can I use?',
    a: 'The checkout shows only the methods enabled for this store: wallet balance, FamGateway UPI in INR, and cryptocurrency invoices through NOWPayments. Each method shows its settlement currency before you confirm.',
  },
  {
    q: 'Why does the checkout show a different settlement currency?',
    a: 'You can browse in any of five currencies, but payment providers settle in specific currencies. FamGateway settles in INR and NOWPayments invoices settle in USD. The checkout shows the exact settlement amount and the conversion rate before you pay; your invoice keeps the currency you chose.',
  },
  {
    q: 'Can I upgrade, reinstall or cancel a server?',
    a: 'Every service page shows only the actions your provider supports. Pterodactyl servers include power controls, console, reinstall, backups and live metrics when a Client API key is connected. Cancellation requests are reviewed by our billing team.',
  },
  {
    q: 'How do refunds work?',
    a: 'Refund eligibility depends on the product and how much of the billing period remains. Open a support ticket from your dashboard and our billing team will review the request. Approved refunds are processed through the original payment method where the provider supports it, or to your Swappy wallet.',
  },
  {
    q: 'Do you offer reseller hosting?',
    a: 'Yes. Apply from the reseller page. Once approved, you get wholesale pricing, a reseller dashboard, scoped API keys and per-key rate limits. Reseller API access is documented with example requests.',
  },
];

export default async function HomePage() {
  const [summary, products, testimonials] = await Promise.all([getStorefrontSummary(), getCatalogProducts(), getTestimonials()]);
  const featured = summary.featured.length > 0 ? summary.featured : products.slice(0, 3);
  const hasLiveStats = summary.productCount > 0 || summary.planVariants > 0 || summary.locationCount > 0;
  const categoryCounts = new Map<string, number>();
  for (const product of products) {
    categoryCounts.set(product.category, (categoryCounts.get(product.category) ?? 0) + 1);
  }

  const structuredData = {
    '@context': 'https://schema.org',
    '@type': 'Organization',
    name: 'Swappy Hosting',
    description: 'Premium VPS, Windows RDP and Pterodactyl game server hosting.',
    url: process.env.APP_URL || 'http://localhost:3000',
  };

  return (
    <>
      <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: JSON.stringify(structuredData) }} />

      {/* ---------------------------------- HERO ---------------------------------- */}
      <section className="relative overflow-hidden pb-16 pt-10 sm:pb-24 sm:pt-16 lg:pb-28 lg:pt-20">
        <div className="pointer-events-none absolute inset-0 -z-10" aria-hidden="true">
          <div className="grid-pattern radial-fade absolute inset-0 opacity-70" />
          <div className="absolute -right-40 top-0 h-[520px] w-[520px] rounded-full bg-brand/10 blur-[120px]" />
          <div className="absolute -left-40 top-40 h-[420px] w-[420px] rounded-full bg-brand/[0.06] blur-[110px]" />
        </div>
        <div className="container-x grid items-center gap-14 lg:grid-cols-[1.02fr_1fr] lg:gap-10">
          <Stagger className="relative z-10" y={22} gap={85} duration={750}>
            <div data-stagger>
              <span className="inline-flex items-center gap-2 rounded-full border border-brand/25 bg-brand-soft/70 py-1.5 pl-1.5 pr-3.5 text-xs font-semibold text-ink backdrop-blur">
                <span className="rounded-full bg-brand px-2 py-0.5 text-[10px] font-extrabold uppercase tracking-wider text-brand-ink">New</span>
                Pterodactyl game hosting, built into Swappy
                <ArrowRight className="h-3.5 w-3.5 text-brand" />
              </span>
            </div>
            <h1 data-stagger className="mt-6 text-balance font-display text-[42px] font-extrabold leading-[1.02] tracking-[-0.045em] text-ink sm:text-6xl lg:text-[68px]">
              Power Your World.
              <br />
              <span className="text-gradient-brand">Host Without Limits.</span>
            </h1>
            <p data-stagger className="mt-6 max-w-xl text-base leading-relaxed text-muted sm:text-lg">
              Reliable VPS, Windows RDP and game server hosting with automated provisioning, real-time server metrics and payments that work where you live. Deploy in minutes, manage everything from one clean dashboard.
            </p>
            <div data-stagger className="mt-8 flex flex-col gap-3 sm:flex-row">
              <ButtonLink href="/pricing" size="lg" className="group">
                Get started
                <ArrowRight className="h-4 w-4 transition-transform group-hover:translate-x-0.5" />
              </ButtonLink>
              <ButtonLink href="/products" size="lg" variant="secondary">
                Explore Plans
              </ButtonLink>
            </div>
            <div data-stagger className="mt-8 flex flex-wrap gap-x-5 gap-y-2.5 text-[13px] font-medium text-muted">
              {['No hidden setup fees', 'UPI, crypto & wallet', '5 local currencies', '24/7 ticket support'].map((item) => (
                <span key={item} className="inline-flex items-center gap-1.5">
                  <CheckCircle2 className="h-4 w-4 text-brand" strokeWidth={2.2} />
                  {item}
                </span>
              ))}
            </div>
          </Stagger>
          <div className="relative">
            <HeroArt />
          </div>
        </div>
      </section>

      {/* ------------------------------ TRUST STRIP ------------------------------- */}
      <section className="border-y border-line bg-surface/50">
        <div className="container-x grid grid-cols-2 gap-4 py-6 sm:grid-cols-4 sm:py-7">
          {[
            { icon: Timer, title: 'Within seconds', text: 'Game servers after verified payment' },
            { icon: ShieldCheck, title: 'Secure billing', text: 'Price and payment checks' },
            { icon: Globe2, title: '6 regions', text: 'Across the product catalog' },
            { icon: Sparkles, title: 'Game servers', text: 'Minecraft eggs and more' },
          ].map((item) => (
            <div key={item.title} className="flex items-center gap-3">
              <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl border border-line bg-card text-brand">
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
          eyebrow="Hosting catalog"
          title="Every workload. One home."
          description="Pick the product that matches your project. Every plan can be configured with its own resources, location, operating system and add-ons."
        />
        <Stagger className="mt-10 grid gap-5 sm:grid-cols-2 lg:grid-cols-3" gap={65}>
          {(Object.entries(CATEGORIES) as [ProductCategoryCode, (typeof CATEGORIES)[ProductCategoryCode]][]).map(([key, meta], index) => {
            const count = categoryCounts.get(key) ?? 0;
            const wide = index === 0;
            return (
              <Link
                key={key}
                href={`/products#${key.toLowerCase()}`}
                data-stagger
                className={`group relative overflow-hidden rounded-2xl border border-line bg-card p-6 shadow-soft transition-all duration-300 hover:-translate-y-1 hover:border-brand/40 hover:shadow-lift ${
                  wide ? 'lg:col-span-2' : ''
                }`}
              >
                <div className={`pointer-events-none absolute inset-0 bg-gradient-to-br ${meta.accent} opacity-70`} aria-hidden="true" />
                <div className="relative flex items-start justify-between gap-4">
                  <span className="flex h-11 w-11 items-center justify-center rounded-xl border border-brand/20 bg-brand-soft text-brand transition-transform duration-300 group-hover:scale-105 group-hover:-rotate-3">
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
      </section>

      {/* ----------------------------- FEATURED PLANS ----------------------------- */}
      <section className="relative overflow-hidden border-y border-line bg-surface/40 py-20 sm:py-24" id="featured">
        <div className="pointer-events-none absolute left-1/2 top-0 h-[360px] w-[760px] -translate-x-1/2 rounded-full bg-brand/[0.07] blur-[110px]" aria-hidden="true" />
        <div className="container-x relative">
          <div className="flex flex-col gap-5 sm:flex-row sm:items-end sm:justify-between">
            <SectionHeading
              align="left"
              eyebrow="Featured packages"
              title="Start with our most-loved plans"
              description="Transparent pricing in your local currency. Customize your billing cycle, server location, and add-ons anytime."
              className="max-w-xl"
            />
            <Link href="/pricing" className={buttonClass('secondary', 'md', 'w-fit shrink-0')}>
              Compare all plans
              <ArrowRight className="h-4 w-4" />
            </Link>
          </div>
          <Stagger className="mt-10" gap={95}>
            <FeaturedPlans products={featured} />
          </Stagger>
          <p className="mt-6 text-center text-xs text-muted">
            Prices reflect current estimated exchange rates. Final currency totals are confirmed at checkout.
          </p>
        </div>
      </section>

      {/* -------------------------------- LOCATIONS ------------------------------- */}
      <section className="container-x py-20 sm:py-24" id="locations">
        <div className="grid items-center gap-12 lg:grid-cols-[1fr_1.05fr]">
          <div>
            <SectionHeading
              align="left"
              eyebrow="Global server locations"
              title="Close to your users. Everywhere they are."
              description="Choose a region during checkout. Product availability varies by location so you always know exactly where your server will live."
            />
            <div className="mt-8 grid gap-3 sm:grid-cols-2">
              {[
                { city: 'Mumbai', country: 'India', tag: 'Asia Pacific', code: 'BOM' },
                { city: 'Singapore', country: 'Singapore', tag: 'Asia Pacific', code: 'SIN' },
                { city: 'Frankfurt', country: 'Germany', tag: 'Europe', code: 'FRA' },
                { city: 'London', country: 'United Kingdom', tag: 'Europe', code: 'LHR' },
                { city: 'New York', country: 'USA', tag: 'North America', code: 'NYC' },
                { city: 'Dallas', country: 'USA', tag: 'North America', code: 'DFW' },
              ].map((loc, index) => (
                <div
                  key={loc.city}
                  className={`flex items-center gap-3 rounded-2xl border border-line bg-card px-4 py-3.5 shadow-soft ${index === 5 ? 'sm:col-span-2' : ''}`}
                >
                  <span className="flex h-10 w-10 items-center justify-center rounded-xl bg-brand-soft font-mono text-[11px] font-bold text-brand">{loc.code}</span>
                  <div className="min-w-0 flex-1">
                    <p className="text-sm font-bold text-ink">{loc.city}, {loc.country}</p>
                    <p className="text-xs text-muted">{loc.tag}</p>
                  </div>
                  <span className="relative flex h-2 w-2">
                    <span className="absolute h-full w-full animate-pulse-dot rounded-full bg-brand/60" />
                    <span className="relative h-2 w-2 rounded-full bg-brand" />
                  </span>
                </div>
              ))}
            </div>
            <p className="mt-5 text-xs leading-relaxed text-muted">
              Location options are read from each product configuration. Exact datacenter availability is confirmed before provisioning.
            </p>
          </div>

          <div className="relative">
            <div className="relative overflow-hidden rounded-[28px] border border-line bg-card p-6 shadow-lift sm:p-8">
              <div className="pointer-events-none absolute inset-0 grid-pattern opacity-50" aria-hidden="true" />
              <div className="pointer-events-none absolute left-1/2 top-1/2 h-[320px] w-[320px] -translate-x-1/2 -translate-y-1/2 rounded-full bg-brand/15 blur-[80px]" aria-hidden="true" />
              <div className="relative mx-auto aspect-square w-full max-w-[420px]">
                <div className="absolute inset-[8%] rounded-full border border-line" />
                <div className="absolute inset-[22%] rounded-full border border-dashed border-brand/30" />
                <div className="absolute inset-[36%] rounded-full border border-line" />
                <div className="absolute left-1/2 top-1/2 h-[62%] w-[30%] -translate-x-1/2 -translate-y-1/2 rounded-[50%] border border-line" />
                <div className="absolute left-1/2 top-1/2 h-px w-[84%] -translate-x-1/2 -translate-y-1/2 bg-line" />
                <div className="absolute left-1/2 top-1/2 h-[84%] w-px -translate-x-1/2 -translate-y-1/2 bg-line" />
                <div className="absolute left-1/2 top-1/2 flex h-20 w-20 -translate-x-1/2 -translate-y-1/2 items-center justify-center rounded-3xl border border-brand/40 bg-surface text-brand shadow-glow">
                  <Globe2 className="h-9 w-9" strokeWidth={1.6} />
                </div>
                {[
                  { code: 'BOM', left: '66%', top: '57%', color: 'bg-brand' },
                  { code: 'SIN', left: '76%', top: '66%', color: 'bg-info' },
                  { code: 'FRA', left: '47%', top: '33%', color: 'bg-warning' },
                  { code: 'LHR', left: '42%', top: '28%', color: 'bg-brand' },
                  { code: 'NYC', left: '22%', top: '38%', color: 'bg-danger' },
                  { code: 'DFW', left: '16%', top: '46%', color: 'bg-danger' },
                ].map((pin) => (
                  <div key={pin.code} className="absolute -translate-x-1/2 -translate-y-1/2" style={{ left: pin.left, top: pin.top }}>
                    <span className={`block h-2.5 w-2.5 rounded-full ${pin.color} ring-4 ring-brand/15`} />
                    <span className="mt-1.5 block rounded-md border border-line bg-surface px-1.5 py-0.5 font-mono text-[9px] font-bold text-ink shadow-soft">{pin.code}</span>
                  </div>
                ))}
              </div>
              <div className="relative mt-2 flex flex-wrap items-center justify-between gap-2 border-t border-line pt-5 text-xs text-muted">
                <span className="inline-flex items-center gap-1.5"><Globe2 className="h-3.5 w-3.5 text-brand" /> {summary.locationCount} production regions</span>
                <Badge variant="outline">Choose at checkout</Badge>
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* ---------------------------------- STATS --------------------------------- */}
      {hasLiveStats && (
      <section className="border-y border-line bg-surface/50 py-14 sm:py-16">
        <div className="container-x">
          <div className="grid grid-cols-2 gap-6 lg:grid-cols-4">
            {[
              { value: summary.productCount, suffix: '', label: 'Hosting products live in the catalog' },
              { value: summary.planVariants, suffix: '', label: 'Resource configurations to choose from' },
              { value: summary.locationCount, suffix: '', label: 'Global regions across the catalog' },
              { value: summary.currencyCount, suffix: '', label: 'Currencies supported at checkout' },
            ].map((stat) => (
              <div key={stat.label} data-stagger className="text-center sm:text-left">
                <CountUp
                  value={stat.value}
                  suffix={stat.suffix}
                  className="font-display text-4xl font-extrabold tracking-[-0.04em] text-ink sm:text-5xl"
                />
                <p className="mx-auto mt-2 max-w-[220px] text-sm leading-relaxed text-muted sm:mx-0">{stat.label}</p>
              </div>
            ))}
          </div>
          <p className="mt-7 text-center text-[11px] text-muted lg:text-left">Metrics update live directly from our production database.</p>
        </div>
      </section>
      )}

      {/* ----------------------------------- WHY ---------------------------------- */}
      <section className="container-x py-20 sm:py-24" id="why">
        <SectionHeading
          eyebrow="Why Swappy"
          title="Hosting built with engineering discipline"
          description="Every capability is built into the core platform. Configure provider credentials and manage integrations directly from your dashboard."
        />
        <Stagger className="mt-10 grid gap-5 sm:grid-cols-2 lg:grid-cols-3" gap={75}>
          {WHY.map((item) => (
            <div key={item.title} data-stagger className="group rounded-2xl border border-line bg-card p-6 shadow-soft transition-all duration-300 hover:-translate-y-1 hover:border-brand/35 hover:shadow-lift">
              <span className="flex h-11 w-11 items-center justify-center rounded-xl border border-brand/20 bg-brand-soft text-brand transition-transform duration-300 group-hover:scale-105">
                <item.icon className="h-5 w-5" strokeWidth={1.9} />
              </span>
              <h3 className="mt-5 font-display text-lg font-bold tracking-tight text-ink">{item.title}</h3>
              <p className="mt-2 text-sm leading-relaxed text-muted">{item.text}</p>
            </div>
          ))}
        </Stagger>
      </section>

      {/* ------------------------------- TESTIMONIALS ------------------------------ */}
      <section className="relative overflow-hidden border-y border-line bg-surface/40 py-20 sm:py-24" id="testimonials">
        <div className="container-x">
          <SectionHeading
            eyebrow="Customer stories"
            title="Real feedback. Never stock quotes."
            description="We publish testimonials only after a customer agrees to share one. As our community grows, their words will appear here."
          />
          {testimonials.length > 0 ? (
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
          ) : (
            <div className="mx-auto mt-10 max-w-3xl">
              <div className="card-base relative overflow-hidden p-2">
                <div className="pointer-events-none absolute inset-0 bg-gradient-to-br from-brand/[0.08] via-transparent to-transparent" aria-hidden="true" />
                <EmptyState
                  icon={MessageSquareQuote}
                  title="Our first customer stories are on the way"
                  description="Be among our first featured customers. If you recently set up a server, share your thoughts from your dashboard and we will showcase your story here."
                  action={<ButtonLink href="/dashboard/tickets" variant="secondary" size="md" className="border-[#111827] bg-[#111827] text-white hover:border-[#1f2937] hover:bg-[#1f2937] hover:text-white">Share feedback</ButtonLink>}
                />
              </div>
            </div>
          )}
        </div>
      </section>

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
                <summary className="flex cursor-pointer items-center justify-between gap-4 px-5 py-4 sm:px-6 sm:py-5">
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
          <div className="pointer-events-none absolute inset-0" aria-hidden="true">
            <div className="absolute -left-24 -top-24 h-72 w-72 rounded-full bg-brand/20 blur-[90px]" />
            <div className="absolute -bottom-24 -right-24 h-72 w-72 rounded-full bg-brand/15 blur-[90px]" />
            <div className="grid-pattern absolute inset-0 opacity-40" />
          </div>
          <div className="relative">
            <span className="eyebrow normal-case justify-center"><span className="eyebrow-dot" /> Ready when you are</span>
            <h2 className="mx-auto mt-4 max-w-2xl text-balance font-display text-3xl font-extrabold tracking-[-0.04em] text-ink sm:text-[42px]">
              Your next server is a few clicks away.
            </h2>
            <p className="mx-auto mt-4 max-w-xl text-balance text-[15px] leading-relaxed text-muted">
              Pick a plan, configure it your way and pay in the currency and method that suits you. We handle the rest.
            </p>
            <div className="mt-8 flex flex-col justify-center gap-3 sm:flex-row">
              <ButtonLink href="/pricing" size="lg">
                <CreditCard className="h-4 w-4" />
                View pricing &amp; deploy
              </ButtonLink>
              <ButtonLink href="/register" size="lg" variant="secondary">
                Create free account
              </ButtonLink>
            </div>
          </div>
        </div>
      </section>
    </>
  );
}
