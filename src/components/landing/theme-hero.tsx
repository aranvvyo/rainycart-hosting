import { ArrowRight, CheckCircle2, Play, RotateCw, Square } from 'lucide-react';
import { ButtonLink } from '@/components/ui';
import { Stagger, Magnetic } from '@/components/motion';

/**
 * Homepage hero recreated from the design reference, using the Swappy theme tokens.
 * Copy is the existing real Swappy copy. Preview figures are illustrative layout only,
 * are hidden from assistive tech, and are not business statistics. Motion is CSS-only
 * or uses the existing Stagger/Magnetic helpers, which respect prefers-reduced-motion.
 * The shared public navigation is rendered by the layout and is not duplicated here.
 */
const TRUST_POINTS = ['No hidden setup fees', 'UPI, crypto & wallet', '5 local currencies', '24/7 ticket support'];
const SIDEBAR = ['Overview', 'My services', 'Wallet', 'Invoices', 'Support', 'Settings'];
const SERVICES = [
  { name: 'Game server', spec: 'Pterodactyl panel', meters: [62, 48, 35] },
  { name: 'VPS', spec: 'Linux, root access', meters: [41, 57, 28] },
  { name: 'RDP', spec: 'Windows Server desktop', meters: [54, 66, 44] },
];
const METER_LABELS = ['CPU', 'Memory', 'Disk'];
const ACTIVITY = ['Server started', 'Backup completed', 'Invoice paid', 'Support ticket answered'];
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
            className="motion-safe:animate-pulse-dot absolute rounded-full bg-neon/80"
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

        {/* Control panel preview. Illustrative layout only; hidden from assistive tech. */}
        <div className="relative mx-auto mt-14 max-w-5xl motion-safe:animate-fade-up" aria-hidden="true">
          <div
            className="relative rounded-[2rem] border border-white/10 bg-surface/70 p-2 shadow-lift backdrop-blur-xl sm:p-3"
            style={{
              maskImage: 'linear-gradient(to bottom, black 60%, transparent 100%)',
              WebkitMaskImage: 'linear-gradient(to bottom, black 60%, transparent 100%)',
            }}
          >
            <div className="flex overflow-hidden rounded-[1.5rem] border border-line bg-bg">
              <aside className="hidden w-52 shrink-0 flex-col gap-1 border-r border-line bg-surface/60 p-4 md:flex">
                <div className="mb-4 flex items-center gap-2.5">
                  <span className="grid h-8 w-8 place-items-center rounded-lg bg-brand text-sm font-bold text-brand-ink">S</span>
                  <span className="font-display text-sm font-bold">Swappy</span>
                </div>
                {SIDEBAR.map((label, index) => (
                  <div key={label} className={`flex items-center gap-2.5 rounded-xl px-3 py-2 text-xs font-medium ${index === 1 ? 'bg-brand-soft text-ink' : 'text-muted'}`}>
                    <span className={`h-1.5 w-1.5 rounded-full ${index === 1 ? 'bg-brand' : 'bg-line'}`} />
                    {label}
                  </div>
                ))}
              </aside>
              <div className="min-w-0 flex-1 p-4 sm:p-6">
                <div className="flex items-center justify-between gap-3">
                  <div>
                    <p className="text-[11px] font-semibold uppercase tracking-wider text-brand">Control panel</p>
                    <p className="mt-1 font-display text-lg font-bold">Your services</p>
                  </div>
                  <span className="rounded-xl bg-brand px-3 py-2 text-xs font-semibold text-brand-ink">Order server</span>
                </div>

                <div className="mt-5 grid gap-3 sm:grid-cols-3">
                  {SERVICES.map((service) => (
                    <div key={service.name} className="rounded-2xl border border-line bg-surface p-4">
                      <div className="flex items-center justify-between gap-2">
                        <span className="text-xs font-semibold">{service.name}</span>
                        <span className="rounded-full bg-brand-soft px-2 py-0.5 text-[10px] font-semibold text-brand">Active</span>
                      </div>
                      <p className="mt-1 text-[11px] text-muted">{service.spec}</p>
                      <div className="mt-4 space-y-2.5">
                        {service.meters.map((value, index) => (
                          <div key={METER_LABELS[index]}>
                            <span className="text-[10px] text-muted">{METER_LABELS[index]}</span>
                            <div className="mt-1 h-1.5 w-full overflow-hidden rounded-full bg-line">
                              <div className="h-full rounded-full bg-brand transition-[width] duration-700 motion-reduce:transition-none" style={{ width: `${value}%` }} />
                            </div>
                          </div>
                        ))}
                      </div>
                    </div>
                  ))}
                </div>

                <div className="mt-4 grid gap-3 lg:grid-cols-[1.4fr_1fr]">
                  <div className="rounded-2xl border border-line bg-surface p-4">
                    <p className="text-xs font-semibold">Recent activity</p>
                    <ul className="mt-3 space-y-2.5">
                      {ACTIVITY.map((item) => (
                        <li key={item} className="flex items-center gap-3 text-xs text-muted">
                          <span className="h-1.5 w-1.5 shrink-0 rounded-full bg-brand" />
                          {item}
                        </li>
                      ))}
                    </ul>
                  </div>
                  <div className="rounded-2xl border border-line bg-surface p-4">
                    <p className="text-xs font-semibold">Power controls</p>
                    <div className="mt-3 grid grid-cols-3 gap-2">
                      <span className="inline-flex items-center justify-center gap-1.5 rounded-xl border border-line bg-bg py-2 text-[11px] font-semibold"><Play className="h-3 w-3 text-brand" />Start</span>
                      <span className="inline-flex items-center justify-center gap-1.5 rounded-xl border border-line bg-bg py-2 text-[11px] font-semibold"><RotateCw className="h-3 w-3 text-brand" />Restart</span>
                      <span className="inline-flex items-center justify-center gap-1.5 rounded-xl border border-line bg-bg py-2 text-[11px] font-semibold"><Square className="h-3 w-3 text-muted" />Stop</span>
                    </div>
                  </div>
                </div>
              </div>
            </div>
          </div>
          <div className="pointer-events-none absolute -bottom-10 left-1/2 h-24 w-[110%] -translate-x-1/2 rounded-[50%] bg-brand/20 blur-3xl" />
        </div>
      </div>
    </section>
  );
}

function RingGauge({ value }: { value: number }) {
  const radius = 26;
  const circumference = 2 * Math.PI * radius;
  return (
    <svg viewBox="0 0 64 64" className="h-16 w-16 -rotate-90" aria-hidden="true">
      <circle cx="32" cy="32" r={radius} fill="none" className="stroke-line" strokeWidth="6" />
      <circle
        cx="32"
        cy="32"
        r={radius}
        fill="none"
        className="stroke-brand transition-[stroke-dashoffset] duration-700 motion-reduce:transition-none"
        strokeWidth="6"
        strokeLinecap="round"
        strokeDasharray={circumference}
        strokeDashoffset={circumference * (1 - value / 100)}
      />
    </svg>
  );
}

const FEATURE_ROWS = [
  {
    title: 'Real metrics, not decoration',
    body: 'CPU, memory, disk and network charts read from the Pterodactyl Client API. When the panel cannot be reached, the dashboard says so.',
    visual: 'gauges' as const,
  },
  {
    title: 'Server controls in one place',
    body: 'Power controls, console, reinstall and backups for connected game servers, with only the actions your provider supports.',
    visual: 'controls' as const,
  },
  {
    title: 'Wallet and invoices',
    body: 'Wallet payments process instantly, and every invoice keeps the currency you chose at checkout.',
    visual: 'invoices' as const,
  },
];

function FeatureVisual({ kind }: { kind: 'gauges' | 'controls' | 'invoices' }) {
  if (kind === 'gauges') {
    return (
      <div className="grid grid-cols-3 gap-2">
        {[64, 41, 72].map((value, index) => (
          <div key={index} className="flex flex-col items-center gap-1.5">
            <RingGauge value={value} />
            <span className="text-[10px] text-muted">{METER_LABELS[index]}</span>
          </div>
        ))}
      </div>
    );
  }
  if (kind === 'controls') {
    return (
      <div className="space-y-2">
        <div className="flex items-center justify-between rounded-xl border border-line bg-surface px-3 py-2 text-[11px]">
          <span className="font-semibold">Console</span>
          <span className="rounded-full bg-brand-soft px-2 py-0.5 text-[10px] font-semibold text-brand">Live</span>
        </div>
        <div className="grid grid-cols-3 gap-2">
          <span className="inline-flex items-center justify-center gap-1.5 rounded-xl border border-line bg-surface py-2 text-[11px] font-semibold"><Play className="h-3 w-3 text-brand" />Start</span>
          <span className="inline-flex items-center justify-center gap-1.5 rounded-xl border border-line bg-surface py-2 text-[11px] font-semibold"><RotateCw className="h-3 w-3 text-brand" />Restart</span>
          <span className="inline-flex items-center justify-center gap-1.5 rounded-xl border border-line bg-surface py-2 text-[11px] font-semibold"><Square className="h-3 w-3 text-muted" />Stop</span>
        </div>
      </div>
    );
  }
  return (
    <ul className="space-y-2">
      {['Invoice issued', 'Wallet top-up', 'Renewal reminder'].map((label) => (
        <li key={label} className="flex items-center justify-between rounded-xl border border-line bg-surface px-3 py-2 text-[11px]">
          <span className="inline-flex items-center gap-2 font-medium"><CheckCircle2 className="h-3.5 w-3.5 text-brand" />{label}</span>
          <span className="text-muted">Paid</span>
        </li>
      ))}
    </ul>
  );
}

export function ThemeFeatureRow() {
  return (
    <section className="container-x pb-20 pt-16 sm:pb-24" aria-labelledby="theme-feature-heading">
      <h2 id="theme-feature-heading" className="text-center font-display text-3xl font-bold tracking-tight sm:text-4xl">
        Everything for your servers <span className="text-gradient-brand">in one place</span>
      </h2>
      <Stagger className="mt-10 grid gap-5 md:grid-cols-3" gap={90} y={18}>
        {FEATURE_ROWS.map((feature) => (
          <article
            key={feature.title}
            data-stagger
            className="group flex flex-col rounded-3xl border border-line bg-surface p-6 shadow-soft transition-[transform,border-color,box-shadow] duration-300 hover:-translate-y-1 hover:border-brand/40 hover:shadow-glow motion-reduce:transition-none motion-reduce:hover:translate-y-0"
          >
            <div aria-hidden="true" className="flex min-h-[10rem] items-center justify-center rounded-2xl border border-line bg-bg p-4">
              <div className="w-full">
                <FeatureVisual kind={feature.visual} />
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
