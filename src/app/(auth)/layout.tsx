import Link from 'next/link';
import { ArrowLeft, Sparkles } from 'lucide-react';
import { LogoMark } from '@/components/logo';
import { ThemeToggle } from '@/components/nav-controls';

/**
 * Authentication shell:
 * left brand panel with the "LET'S CONNECT / WITH OUR SPHERE / ECOSYSTEM" headline
 * and giant SPHERE watermark, right glass form column. Follows the global light/dark theme.
 */
export default function AuthLayout({ children }: { children: React.ReactNode }) {
  return (
    <div className="auth-shell auth-scene relative flex min-h-screen flex-col overflow-hidden bg-bg text-ink">
      {/* Cinematic animated background */}
      <div className="pointer-events-none absolute inset-0" aria-hidden="true">
        <div className="auth-scene-bg absolute inset-0" />
        <div className="auth-orb-a absolute -left-28 top-[-12%] h-[460px] w-[460px] rounded-full bg-[radial-gradient(circle_at_35%_30%,rgb(var(--brand)/0.3),rgb(var(--brand)/0.06)_55%,transparent_72%)] blur-2xl" />
        <div className="auth-orb-b absolute right-[-10%] bottom-[-20%] h-[600px] w-[600px] rounded-full bg-[radial-gradient(circle_at_50%_40%,rgb(var(--brand)/0.2),rgb(var(--brand)/0.05)_55%,transparent_74%)] blur-2xl" />
        <div
          className="absolute inset-0 opacity-[0.07]"
          style={{
            backgroundImage:
              'linear-gradient(to right, rgb(var(--ink) / 0.16) 1px, transparent 1px), linear-gradient(to bottom, rgb(var(--ink) / 0.16) 1px, transparent 1px)',
            backgroundSize: '58px 58px',
            maskImage: 'radial-gradient(ellipse 78% 68% at 40% 42%, black 10%, transparent 76%)',
            WebkitMaskImage: 'radial-gradient(ellipse 78% 68% at 40% 42%, black 10%, transparent 76%)',
          }}
        />
        {/* Glossy 3D sphere glow */}
        <div className="absolute left-[7%] top-1/2 hidden h-[360px] w-[360px] -translate-y-1/2 md:block xl:h-[440px] xl:w-[440px]">
          <div className="absolute inset-0 rounded-full bg-[conic-gradient(from_210deg,rgb(var(--brand)/0),rgb(var(--brand)/0.3),rgb(var(--ink)/0.06),rgb(var(--bg)/0.45),rgb(var(--brand)/0))] opacity-60 blur-[3px]" />
          <div className="absolute inset-[11%] rounded-full border border-line bg-[radial-gradient(circle_at_32%_26%,rgb(255_255_255/0.22),rgb(var(--brand)/0.14)_32%,rgb(8_28_24/0.9)_68%)] shadow-[inset_-40px_-50px_90px_rgba(0,0,0,0.55),0_60px_120px_-40px_rgb(var(--brand)/0.4)]" />
          <div className="absolute inset-[3%] rounded-full border border-brand/20" />
          <div className="absolute left-[26%] top-[18%] h-10 w-24 -rotate-[28deg] rounded-full bg-white/15 blur-md" />
        </div>
        <div className="absolute inset-x-0 bottom-0 h-40 bg-gradient-to-t from-bg to-transparent" />
      </div>

      {/* Top bar */}
      <header className="relative z-20 flex h-[76px] shrink-0 items-center justify-between px-5 sm:px-8 lg:px-12">
        <Link href="/" className="group inline-flex items-center gap-2.5" aria-label="Swappy Hosting — home">
          <LogoMark className="transition-transform duration-300 group-hover:-translate-y-0.5" />
          <span className="flex flex-col leading-none">
            <span className="font-display text-[16px] font-bold tracking-[-0.03em] text-ink">Swappy</span>
            <span className="mt-1 text-[8px] font-bold uppercase tracking-[0.32em] text-brand">Hosting</span>
          </span>
        </Link>
        <div className="flex items-center gap-2.5 sm:gap-3">
          <span className="hidden items-center gap-2 text-[10px] font-bold uppercase tracking-[0.3em] text-brand sm:inline-flex">
            <span className="h-1.5 w-1.5 rounded-full bg-brand shadow-[0_0_10px_2px_rgb(var(--brand)/0.6)]" />
            Ecosystem
          </span>
          <ThemeToggle />
          <Link
            href="/"
            className="inline-flex items-center gap-1.5 rounded-full border border-line bg-card/70 px-3.5 py-1.5 text-xs font-semibold text-muted transition hover:border-brand/50 hover:text-ink"
          >
            <ArrowLeft className="h-3.5 w-3.5" /> Back
          </Link>
        </div>
      </header>

      {/* Main */}
      <main
        id="main-content"
        className="relative z-10 mx-auto grid w-full max-w-[1320px] flex-1 grid-cols-1 items-center gap-10 px-5 pb-8 pt-2 sm:px-8 md:grid-cols-[minmax(0,1.04fr)_minmax(0,0.96fr)] md:gap-12 lg:px-12 lg:gap-16"
      >
        {/* Brand panel */}
        <section className="relative hidden min-h-[600px] min-w-0 flex-col justify-center overflow-hidden md:flex">
          <div className="relative z-10 max-w-[560px]">
            <p className="inline-flex items-center gap-2 rounded-full border border-brand/25 bg-brand-soft/70 px-3 py-1 text-[10px] font-bold uppercase tracking-[0.28em] text-brand">
              <Sparkles className="h-3 w-3" /> Ecosystem
            </p>
            <h1 className="mt-6 break-words font-display text-[clamp(34px,4.5vw,56px)] font-extrabold leading-[0.96] tracking-[-0.045em]">
              <span className="auth-title-gradient block">LET&apos;S CONNECT</span>
              <span className="mt-1 block text-ink">WITH OUR SPHERE</span>
              <span className="mt-1 block bg-gradient-to-b from-ink/70 to-muted bg-clip-text text-transparent">ECOSYSTEM</span>
            </h1>
            <p className="mt-9 max-w-[360px] text-[15px] leading-relaxed text-muted sm:text-base">
              Seamlessly enhance the future through our sphere technology. One secure account for your servers, billing and support.
            </p>
          </div>
          {/* Giant watermark */}
          <span
            aria-hidden="true"
            className="pointer-events-none absolute -bottom-[8%] left-[-3%] select-none bg-gradient-to-b from-ink/[0.14] to-ink/[0.015] bg-clip-text font-display text-[clamp(150px,20vw,250px)] font-extrabold leading-none tracking-[-0.08em] text-transparent"
          >
            SPHERE
          </span>
        </section>

        {/* Form panel */}
        <section className="relative w-full min-w-0">
          {/* Compact mobile brand */}
          <div className="auth-rise mb-5 text-center md:hidden">
            <p className="font-display text-[26px] font-extrabold leading-[1.02] tracking-[-0.04em]">
              <span className="auth-title-gradient">LET&apos;S CONNECT</span>
              <br />
              <span className="text-ink">WITH OUR SPHERE</span>
            </p>
            <p className="mt-1.5 text-[11px] font-semibold uppercase tracking-[0.26em] text-brand">Ecosystem</p>
          </div>
          <div className="mx-auto w-full max-w-[420px]">{children}</div>
          <p className="mt-5 text-center text-[11px] text-muted">
            Copyright © {new Date().getFullYear()} Swappy Hosting. All Rights Reserved.
          </p>
        </section>
      </main>
    </div>
  );
}
