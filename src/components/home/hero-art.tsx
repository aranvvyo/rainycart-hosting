'use client';

import { useEffect, useRef } from 'react';
import { Activity, Check, Cpu, Globe2, HardDrive, LockKeyhole, Server, ShieldCheck, Terminal, Zap } from 'lucide-react';

/**
 * Animated hosting infrastructure illustration.
 * A control-plane card, orbiting region nodes and live-looking (but clearly illustrative) server tiles.
 * Uses Anime.js v4 with a calm, low-frequency loop. Stops under prefers-reduced-motion.
 */
export function HeroArt() {
  const ref = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const root = ref.current;
    if (!root) return;
    if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) return;
    let cleanup: (() => void) | undefined;
    let cancelled = false;
    import('animejs').then(({ animate, stagger }) => {
      if (cancelled) return;
      const entrance = animate(root.querySelectorAll('[data-art]'), {
        opacity: [0, 1],
        translateY: [26, 0],
        scale: [0.96, 1],
        duration: 900,
        delay: stagger(110, { start: 180 }),
        ease: 'out(3)',
      });
      const floaters = animate(root.querySelectorAll('[data-float]'), {
        translateY: [-7, 7],
        translateX: [0, 5],
        rotate: [-1.2, 1.2],
        loop: true,
        alternate: true,
        duration: 4200,
        delay: stagger(380),
        ease: 'inOut(2)',
      });
      const pulse = animate(root.querySelectorAll('[data-ping]'), {
        scale: [0.65, 1.9],
        opacity: [0.7, 0],
        loop: true,
        duration: 2400,
        delay: stagger(320),
        ease: 'out(2)',
      });
      const scanTarget = root.querySelector('[data-scan]');
      const scan = scanTarget
        ? animate(scanTarget, {
            translateX: ['-120%', '420%'],
            loop: true,
            duration: 3800,
            ease: 'inOut(2)',
          })
        : null;
      cleanup = () => {
        entrance.pause();
        floaters.pause();
        pulse.pause();
        scan?.pause();
      };
    });
    return () => {
      cancelled = true;
      cleanup?.();
    };
  }, []);

  return (
    <div ref={ref} className="relative mx-auto w-full max-w-[560px]" aria-label="Illustration of the RainyCart hosting control plane" role="img">
      {/* soft glow */}
      <div className="pointer-events-none absolute inset-0 -z-10" aria-hidden="true">
        <div className="absolute left-1/2 top-1/2 h-[420px] w-[420px] -translate-x-1/2 -translate-y-1/2 rounded-full bg-brand/20 blur-[100px]" />
      </div>

      {/* orbit rings */}
      <div className="pointer-events-none absolute inset-0 flex items-center justify-center" aria-hidden="true">
        <div className="h-[430px] w-[430px] rounded-full border border-line/70 sm:h-[500px] sm:w-[500px]" />
        <div className="absolute h-[310px] w-[310px] rounded-full border border-dashed border-brand/25 sm:h-[360px] sm:w-[360px]" />
      </div>

      {/* floating chips */}
      <div data-art data-float className="absolute -left-2 top-8 z-20 hidden sm:block">
        <div className="flex items-center gap-2 rounded-2xl border border-line bg-card/95 px-3.5 py-2.5 shadow-lift backdrop-blur">
          <span className="flex h-8 w-8 items-center justify-center rounded-lg bg-brand-soft text-brand"><Zap className="h-4 w-4" /></span>
          <div>
            <p className="text-[10px] font-bold uppercase tracking-wider text-muted">Provisioning</p>
            <p className="text-xs font-bold text-ink">Automated via Pterodactyl</p>
          </div>
        </div>
      </div>
      <div data-art data-float className="absolute -right-1 top-24 z-20 hidden sm:block">
        <div className="flex items-center gap-2 rounded-2xl border border-line bg-card/95 px-3.5 py-2.5 shadow-lift backdrop-blur">
          <span className="flex h-8 w-8 items-center justify-center rounded-lg bg-brand-soft text-brand"><ShieldCheck className="h-4 w-4" /></span>
          <div>
            <p className="text-[10px] font-bold uppercase tracking-wider text-muted">Payments</p>
            <p className="text-xs font-bold text-ink">UPI · Crypto · Wallet</p>
          </div>
        </div>
      </div>
      <div data-art data-float className="absolute -bottom-3 right-4 z-20 hidden sm:block">
        <div className="flex items-center gap-2.5 rounded-2xl border border-brand/30 bg-card/95 px-4 py-3 shadow-lift backdrop-blur">
          <span className="relative flex h-2.5 w-2.5">
            <span data-ping className="absolute inline-flex h-full w-full rounded-full bg-brand" />
            <span className="relative inline-flex h-2.5 w-2.5 rounded-full bg-brand" />
          </span>
          <div>
            <p className="text-[10px] font-bold uppercase tracking-wider text-muted">Global edge</p>
            <p className="text-xs font-bold text-ink">5 regions · 5 currencies</p>
          </div>
        </div>
      </div>

      {/* Main dashboard card */}
      <div data-art className="relative z-10 overflow-hidden rounded-[26px] border border-line bg-surface shadow-[0_50px_90px_-40px_rgba(0,0,0,0.65)]">
        {/* top bar */}
        <div className="flex items-center justify-between border-b border-line px-5 py-3.5">
          <div className="flex items-center gap-2">
            <span className="h-2.5 w-2.5 rounded-full bg-danger/70" />
            <span className="h-2.5 w-2.5 rounded-full bg-warning/70" />
            <span className="h-2.5 w-2.5 rounded-full bg-brand/70" />
            <span className="ml-2 font-mono text-[10px] text-muted">rainycart.host / control-plane</span>
          </div>
          <span className="inline-flex items-center gap-1.5 rounded-full border border-brand/25 bg-brand-soft px-2 py-1 text-[9px] font-extrabold uppercase tracking-wider text-brand">
            <span className="h-1.5 w-1.5 animate-pulse-dot rounded-full bg-brand" /> Live
          </span>
        </div>

        <div className="grid grid-cols-[76px_1fr] sm:grid-cols-[104px_1fr]">
          {/* mini sidebar */}
          <div className="border-r border-line bg-card/70 p-3">
            <div className="mb-6 flex items-center gap-2">
              <span className="flex h-7 w-7 items-center justify-center rounded-lg bg-brand text-brand-ink"><Server className="h-3.5 w-3.5" /></span>
              <span className="hidden font-display text-xs font-bold text-ink sm:inline">Servers</span>
            </div>
            <div className="space-y-1.5">
              {[true, false, false, false, false].map((active, i) => (
                <div key={i} className={`flex items-center gap-2 rounded-lg px-2 py-2 ${active ? 'bg-brand text-brand-ink' : 'text-muted'}`}>
                  <span className={`h-1.5 w-1.5 rounded-full ${active ? 'bg-brand-ink' : 'bg-current opacity-50'}`} />
                  <span className={`h-1.5 rounded-full ${active ? 'w-9 bg-brand-ink/70' : 'w-7 bg-current opacity-30'}`} />
                </div>
              ))}
            </div>
            <div className="mt-8 hidden space-y-1.5 sm:block">
              {[6, 8, 5].map((w, i) => (
                <div key={i} className="h-1.5 rounded-full bg-line" style={{ width: `${w * 6}px` }} />
              ))}
            </div>
          </div>

          {/* dashboard body */}
          <div className="relative p-4 sm:p-5">
            <div className="pointer-events-none absolute inset-y-0 left-0 z-10 w-28 -skew-x-12 bg-gradient-to-r from-transparent via-white/[0.04] to-transparent" data-scan aria-hidden="true" />
            <div className="flex items-start justify-between gap-3">
              <div>
                <p className="text-[10px] font-bold uppercase tracking-[0.16em] text-muted">My services</p>
                <h3 className="mt-1 font-display text-lg font-bold tracking-tight text-ink">Production fleet</h3>
              </div>
              <button type="button" tabIndex={-1} className="rounded-lg bg-brand px-2.5 py-1.5 text-[10px] font-extrabold text-brand-ink" aria-hidden="true">+ Deploy</button>
            </div>

            <div className="mt-4 grid grid-cols-3 gap-2">
              <MiniStat icon={<Cpu className="h-3.5 w-3.5" />} label="vCPU" value="8" />
              <MiniStat icon={<Activity className="h-3.5 w-3.5" />} label="RAM" value="24 GB" />
              <MiniStat icon={<HardDrive className="h-3.5 w-3.5" />} label="NVMe" value="320 GB" />
            </div>

            {/* chart tile */}
            <div data-art className="mt-3 rounded-2xl border border-line bg-card p-3.5">
              <div className="flex items-center justify-between">
                <p className="text-[10px] font-bold uppercase tracking-wider text-muted">Fleet CPU load</p>
                <span className="font-mono text-[10px] text-brand">normal</span>
              </div>
              <div className="relative mt-3 h-[86px] w-full overflow-hidden">
                <svg viewBox="0 0 320 86" preserveAspectRatio="none" className="h-full w-full" aria-hidden="true">
                  <defs>
                    <linearGradient id="heroArea" x1="0" y1="0" x2="0" y2="1">
                      <stop offset="0%" stopColor="rgb(var(--brand))" stopOpacity="0.34" />
                      <stop offset="100%" stopColor="rgb(var(--brand))" stopOpacity="0" />
                    </linearGradient>
                  </defs>
                  {[18, 43, 68].map((y) => (
                    <line key={y} x1="0" y1={y} x2="320" y2={y} stroke="rgb(var(--line))" strokeWidth="1" strokeDasharray="3 5" />
                  ))}
                  <path
                    d="M0 66 C18 62 24 44 42 48 S68 60 86 38 S118 54 136 34 S164 20 184 40 S216 58 234 30 S264 44 282 22 S306 30 320 14 L320 86 L0 86 Z"
                    fill="url(#heroArea)"
                  />
                  <path
                    d="M0 66 C18 62 24 44 42 48 S68 60 86 38 S118 54 136 34 S164 20 184 40 S216 58 234 30 S264 44 282 22 S306 30 320 14"
                    fill="none"
                    stroke="rgb(var(--brand))"
                    strokeWidth="2.4"
                    strokeLinecap="round"
                  />
                </svg>
              </div>
            </div>

            <div className="mt-3 grid grid-cols-2 gap-2.5">
              <ServerTile name="vps-mumbai-01" meta="Ubuntu 24.04" icon={<Terminal className="h-3.5 w-3.5" />} active />
              <ServerTile name="mc-singapore" meta="Paper 1.21" icon={<Globe2 className="h-3.5 w-3.5" />} />
            </div>
          </div>
        </div>
      </div>

      {/* bottom security badge */}
      <div data-art className="relative z-10 mx-auto -mt-3 flex w-[78%] items-center justify-between gap-3 rounded-2xl border border-line bg-card px-4 py-3 shadow-lift">
        <div className="flex items-center gap-2.5">
          <span className="flex h-8 w-8 items-center justify-center rounded-lg bg-brand-soft text-brand"><LockKeyhole className="h-4 w-4" /></span>
          <div>
            <p className="text-xs font-bold text-ink">Encrypted credentials</p>
            <p className="text-[10px] text-muted">AES-256-GCM at rest · keys never reach the browser</p>
          </div>
        </div>
        <span className="hidden h-6 w-6 items-center justify-center rounded-full bg-brand text-brand-ink sm:flex"><Check className="h-3.5 w-3.5" strokeWidth={3} /></span>
      </div>
    </div>
  );
}

function MiniStat({ icon, label, value }: { icon: React.ReactNode; label: string; value: string }) {
  return (
    <div className="rounded-xl border border-line bg-elevated/60 px-2.5 py-2">
      <div className="flex items-center gap-1 text-[9px] font-bold uppercase tracking-wider text-muted">
        <span className="text-brand">{icon}</span>
        {label}
      </div>
      <div className="mt-0.5 text-sm font-bold tracking-tight text-ink">{value}</div>
    </div>
  );
}

function ServerTile({ name, meta, icon, active = false }: { name: string; meta: string; icon: React.ReactNode; active?: boolean }) {
  return (
    <div className={`rounded-xl border px-2.5 py-2.5 ${active ? 'border-brand/40 bg-brand-soft/50' : 'border-line bg-elevated/40'}`}>
      <div className="flex items-center justify-between">
        <span className="flex h-6 w-6 items-center justify-center rounded-md bg-card text-brand">{icon}</span>
        <span className={`h-1.5 w-1.5 rounded-full ${active ? 'bg-brand' : 'bg-muted/50'}`} />
      </div>
      <p className="mt-2 truncate text-[11px] font-bold text-ink">{name}</p>
      <p className="truncate text-[9px] text-muted">{meta}</p>
    </div>
  );
}
