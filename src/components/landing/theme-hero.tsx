import { ArrowRight, CheckCircle2 } from 'lucide-react';
import { ButtonLink } from '@/components/ui';
import { Stagger, Magnetic } from '@/components/motion';

/**
 * Homepage hero recreated from the design reference, using the Swappy theme tokens.
 * Copy is the existing real Swappy copy. No statistics, reviews or prices are invented.
 * Motion is CSS-only or uses the existing Stagger/Magnetic helpers, which respect
 * prefers-reduced-motion. The global public navigation is rendered by the layout and is not duplicated here.
 */
const TRUST_POINTS = ['No hidden setup fees', 'UPI, crypto & wallet', '5 local currencies', '24/7 ticket support'];
const SIDEBAR = ['Overview', 'My services', 'Wallet', 'Support', 'Settings'];

const STARS: Array<{ top: string; left: string; size: number; delay: string }> = [
  { top: '12%', left: '8%', size: 3, delay: '0s' },
  { top: '26%', left: '92%', size: 2, delay: '1.2s' },
  { top: '46%', left: '14%', size: 2, delay: '0.6s' },
  { top: '34%', left: '78%', size: 3, delay: '2s' },
  { top: '62%', left: '88%', size: 2, delay: '1.6s' },
  { top: '8%', left: '56%', size: 2, delay: '0.3s' },
];

export function ThemeHero() {
  return (
    <section className="relative isolate overflow-hidden pb-0 pt-10 sm:pt-16 lg:pt-20">
      {/* Background: layered glow, grid and stars. Decorative only. */}
      <div className="pointer-events-none absolute inset-0 -z-10" aria-hidden="true">
        <div className="grid-pattern radial-fade absolute inset-0 opacity-70" />
        <div className="motion-safe:animate-float-y absolute left-1/2 top-[-12%] h-[560px] w-[min(90vw,820px)] -translate-x-1/2 rounded-full bg-brand/15 blur-[130px]" />
        <div className="absolute -right-40 top-24 h-[420px] w-[420px] rounded-full bg-brand/10 blur-[120px]" />
        <div className="absolute -left-40 top-64 h-[360px] w-[360px] rounded-full bg-brand/[0.07] blur-[110px]" />
        {STARS.map((star, index) => (
          <span
            key={index}
            className="motion-safe:animate-pulse-dot absolute rounded-full bg-brand-neon/80"
            style={{ top: star.top, left: star.left, width: star.size, height: star.size, animationDelay: star.delay }}
          />
        ))}
      </div>

      <div className="container-x">
        <Stagger className="mx-auto max-w-4xl text-center" y={22} gap={85} duration={750}>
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
          <p data-stagger className="mx-auto mt-6 max-w-2xl text-base leading-relaxed text-muted sm:text-lg">
            Reliable VPS, Windows RDP and game server hosting with automated provisioning, real-time server metrics and payments that work where you live. Deploy in minutes, manage everything from one clean dashboard.
          </p>
          <div data-stagger className="mt-8 flex flex-col justify-center gap-3 sm:flex-row">
            <Magnetic className="w-full sm:w-auto">
              <ButtonLink href="/pricing" size="lg" className="group w-full sm:w-auto">
                Get started
                <ArrowRight className="h-4 w-4 transition-transform group-hover:translate-x-0.5" />
              </ButtonLink>
            </Magnetic>
            <ButtonLink href="/products" size="lg" variant="secondary" className="w-full sm:w-auto">
              Explore Plans
            </ButtonLink>
          </div>
          <div data-stagger className="mt-8 flex flex-wrap justify-center gap-x-5 gap-y-2.5 text-[13px] font-medium text-muted">
            {TRUST_POINTS.map((item) => (
              <span key={item} className="inline-flex items-center gap-1.5">
                <CheckCircle2 className="h-4 w-4 text-brand" strokeWidth={2.2} />
                {item}
              </span>
            ))}
          </div>
        </Stagger>

        {/* Dashboard preview: layout only, with no figures. Faded at the bottom into a curved edge. */}
        <div className="relative mx-auto mt-14 max-w-5xl motion-safe:animate-fade-up" aria-hidden="true">
          <div
            className="rounded-[2rem] border border-line bg-surface/80 p-3 shadow-lift backdrop-blur sm:p-4"
            style={{ maskImage: 'linear-gradient(to bottom, black 62%, transparent 100%)', WebkitMaskImage: 'linear-gradient(to bottom, black 62%, transparent 100%)' }}
          >
            <div className="mb-3 flex items-center gap-1.5 px-2 pt-1">
              <span className="h-2.5 w-2.5 rounded-full bg-danger/70" />
              <span className="h-2.5 w-2.5 rounded-full bg-warning/70" />
              <span className="h-2.5 w-2.5 rounded-full bg-brand/70" />
            </div>
            <div className="flex gap-3">
              <aside className="hidden w-44 shrink-0 space-y-1.5 rounded-2xl border border-line bg-bg p-3 md:block">
                <div className="mb-3 flex items-center gap-2 px-1">
                  <span className="grid h-6 w-6 place-items-center rounded-md bg-brand text-[11px] font-bold text-brand-ink">S</span>
                  <span className="text-xs font-semibold text-ink">Swappy</span>
                </div>
                {SIDEBAR.map((label, index) => (
                  <div key={label} className={`rounded-lg px-2.5 py-2 text-xs ${index === 0 ? 'bg-brand-soft font-semibold text-ink' : 'text-muted'}`}>
                    {label}
                  </div>
                ))}
              </aside>
              <div className="min-w-0 flex-1 space-y-3">
                <div className="rounded-2xl border border-line bg-bg p-4">
                  <div className="h-3 w-36 rounded bg-line" />
                  <div className="mt-2 h-2 w-56 max-w-full rounded bg-line/70" />
                </div>
                <div className="grid gap-3 sm:grid-cols-3">
                  {['Game server', 'VPS', 'RDP'].map((label) => (
                    <div key={label} className="rounded-2xl border border-line bg-bg p-4">
                      <div className="flex items-center justify-between">
                        <span className="text-xs font-semibold text-ink">{label}</span>
                        <span className="rounded-full bg-brand-soft px-2 py-0.5 text-[10px] font-semibold text-brand">Preview</span>
                      </div>
                      <div className="mt-4 h-1.5 w-full rounded-full bg-line">
                        <div className="h-1.5 w-2/3 rounded-full bg-brand" />
                      </div>
                      <div className="mt-2 h-1.5 w-full rounded-full bg-line">
                        <div className="h-1.5 w-1/3 rounded-full bg-brand-strong/70" />
                      </div>
                    </div>
                  ))}
                </div>
                <div className="rounded-2xl border border-line bg-bg p-4">
                  <div className="h-3 w-28 rounded bg-line" />
                  <div className="mt-4 space-y-2.5">
                    {[0, 1, 2].map((row) => (
                      <div key={row} className="flex items-center gap-3">
                        <span className="h-2 w-2 shrink-0 rounded-full bg-brand" />
                        <span className="h-2 flex-1 rounded bg-line/80" style={{ maxWidth: `${88 - row * 14}%` }} />
                      </div>
                    ))}
                  </div>
                </div>
              </div>
            </div>
          </div>
          <div aria-hidden="true" className="pointer-events-none absolute -bottom-10 left-1/2 h-24 w-[110%] -translate-x-1/2 rounded-[50%] bg-brand/20 blur-3xl" />
        </div>
      </div>
    </section>
  );
}

const FEATURE_ROWS = [
  {
    title: 'Real metrics, not decoration',
    body: 'CPU, memory, disk and network charts read from the Pterodactyl Client API. When the panel cannot be reached, the dashboard says so.',
    bars: [70, 45, 85],
  },
  {
    title: 'Server controls in one place',
    body: 'Power controls, console, reinstall and backups for connected game servers, with only the actions your provider supports.',
    bars: [55, 80, 35],
  },
  {
    title: 'Wallet and invoices',
    body: 'Wallet payments process instantly, and every invoice keeps the currency you chose at checkout.',
    bars: [90, 60, 40],
  },
];

export function ThemeFeatureRow() {
  return (
    <section className="container-x pb-20 pt-16 sm:pb-24" aria-labelledby="theme-feature-heading">
      <h2 id="theme-feature-heading" className="text-center font-display text-3xl font-bold tracking-tight sm:text-4xl">
        Everything for your servers <span className="text-gradient-brand">in one place</span>
      </h2>
      <Stagger className="mt-10 grid gap-5 md:grid-cols-3" gap={90} y={18}>
        {FEATURE_ROWS.map((feature) => (
          <article key={feature.title} data-stagger className="group rounded-3xl border border-line bg-surface p-6 shadow-soft transition-[transform,border-color] duration-300 hover:-translate-y-1 hover:border-brand/40 motion-reduce:transition-none motion-reduce:hover:translate-y-0">
            <div aria-hidden="true" className="rounded-2xl border border-line bg-bg p-4">
              <div className="flex h-24 items-end gap-2">
                {feature.bars.map((height, index) => (
                  <div key={index} className="flex-1 rounded-t-md bg-brand/80 transition-[height] duration-500 group-hover:bg-brand motion-reduce:transition-none" style={{ height: `${height}%` }} />
                ))}
              </div>
            </div>
            <h3 className="mt-5 font-display text-lg font-semibold">{feature.title}</h3>
            <p className="mt-2 text-sm leading-6 text-muted">{feature.body}</p>
          </article>
        ))}
      </Stagger>
    </section>
  );
}
