import Link from 'next/link';

/**
 * Hero screen recreated from the design reference, using the SWAPPY theme tokens
 * (brand green, surface, ink, line). Not mounted on the homepage; mount it where
 * it is needed. Contains no invented statistics, reviews or prices.
 */
const NAV = [
  { label: 'Home', href: '/' },
  { label: 'Pricing', href: '/pricing' },
  { label: 'Products', href: '/products' },
  { label: 'Legal', href: '/legal' },
];

const FEATURES = [
  { title: 'VPS hosting', body: 'Linux servers you control, with root access and clear renewal dates.' },
  { title: 'RDP servers', body: 'Windows desktops for remote work, ready when you need them.' },
  { title: 'Wallet and invoices', body: 'Top up once, then see every charge and invoice in one place.' },
];

export function ThemeHero() {
  return (
    <section className="relative isolate overflow-hidden bg-bg text-ink">
      <div aria-hidden className="pointer-events-none absolute inset-0 -z-10">
        <div className="absolute left-1/2 top-[-10%] h-[70%] w-[90%] -translate-x-1/2 rounded-full bg-brand/15 blur-3xl" />
        <div
          className="absolute inset-0 opacity-[0.35]"
          style={{
            backgroundImage:
              'linear-gradient(to right, rgb(var(--line) / 0.5) 1px, transparent 1px), linear-gradient(to bottom, rgb(var(--line) / 0.5) 1px, transparent 1px)',
            backgroundSize: '48px 48px',
          }}
        />
      </div>

      <header className="mx-auto mt-5 flex max-w-6xl items-center justify-between gap-4 rounded-2xl border border-line bg-surface/80 px-4 py-3 backdrop-blur sm:px-6">
        <Link href="/" className="flex items-center gap-2 font-display text-lg font-bold tracking-tight">
          <span aria-hidden className="grid h-8 w-8 place-items-center rounded-lg bg-brand text-brand-ink">S</span>
          SWAPPY
        </Link>
        <nav aria-label="Primary" className="hidden items-center gap-6 text-sm text-muted md:flex">
          {NAV.map((item) => (
            <Link key={item.href} href={item.href} className="transition-colors hover:text-ink">
              {item.label}
            </Link>
          ))}
        </nav>
        <div className="flex items-center gap-2">
          <Link href="/login" className="rounded-xl px-3 py-2 text-sm font-medium text-muted transition-colors hover:text-ink">
            Sign in
          </Link>
          <Link href="/register" className="rounded-xl bg-brand px-4 py-2 text-sm font-semibold text-brand-ink transition-colors hover:bg-brand-strong">
            Create account
          </Link>
        </div>
      </header>

      <div className="mx-auto max-w-4xl px-4 pt-16 text-center sm:pt-24">
        <p className="mx-auto inline-flex items-center gap-2 rounded-full border border-line bg-surface px-4 py-1.5 text-xs font-medium text-muted">
          Hosting for VPS and RDP
        </p>
        <h1 className="mt-6 font-display text-4xl font-bold tracking-tight sm:text-6xl">
          Easy server management
          <span className="block text-brand">for your remote team</span>
        </h1>
        <p className="mx-auto mt-5 max-w-2xl text-base text-muted sm:text-lg">
          Order, renew and manage your servers from one dashboard. SWAPPY keeps pricing clear and support close.
        </p>
        <div className="mt-8 flex flex-col items-center justify-center gap-3 sm:flex-row">
          <Link href="/pricing" className="inline-flex w-full items-center justify-center rounded-xl bg-brand px-6 py-3 text-sm font-semibold text-brand-ink shadow-glow transition-colors hover:bg-brand-strong sm:w-auto">
            View plans
          </Link>
          <Link href="/register" className="inline-flex w-full items-center justify-center rounded-xl border border-line bg-surface px-6 py-3 text-sm font-semibold transition-colors hover:border-brand sm:w-auto">
            Create your account
          </Link>
        </div>
      </div>

      <div className="mx-auto mt-14 max-w-4xl px-4 pb-4">
        <div aria-hidden className="rounded-3xl border border-line bg-surface p-3 shadow-lift sm:p-4">
          <div className="flex gap-3">
            <div className="hidden w-40 shrink-0 space-y-2 rounded-2xl bg-bg p-3 sm:block">
              {['Home', 'Services', 'Wallet', 'Orders', 'Support'].map((label) => (
                <div key={label} className="rounded-lg px-2 py-1.5 text-xs text-muted">{label}</div>
              ))}
            </div>
            <div className="flex-1 space-y-3 rounded-2xl bg-bg p-4">
              <div className="h-4 w-40 rounded bg-line" />
              <div className="grid grid-cols-2 gap-3">
                <div className="h-20 rounded-xl border border-line bg-surface" />
                <div className="h-20 rounded-xl border border-line bg-surface" />
              </div>
              <div className="h-28 rounded-xl border border-line bg-surface" />
            </div>
          </div>
        </div>
      </div>

      <div className="mx-auto max-w-6xl px-4 pb-20 pt-10">
        <h2 className="text-center font-display text-2xl font-semibold tracking-tight sm:text-3xl">
          Everything for your servers in one place
        </h2>
        <div className="mt-8 grid gap-4 md:grid-cols-3">
          {FEATURES.map((feature) => (
            <article key={feature.title} className="rounded-2xl border border-line bg-surface p-6 shadow-soft">
              <h3 className="font-display text-lg font-semibold">{feature.title}</h3>
              <p className="mt-2 text-sm leading-6 text-muted">{feature.body}</p>
            </article>
          ))}
        </div>
      </div>
    </section>
  );
}
