import Link from 'next/link';
import { ArrowLeft, Menu } from 'lucide-react';
import { GlobeScene } from '@/components/globe-scene';
import { LogoMark } from '@/components/logo';
import { getStorefrontSummary } from '@/lib/catalog';

/**
 * Authentication shell in the dark sphere style:
 * top bar with Back + menu, left "LET'S CONNECT / WITH OUR SPHERE" form column,
 * right dotted globe scene, and a copyright footer. Always dark via .auth-shell.
 */
export default async function AuthLayout({ children }: { children: React.ReactNode }) {
  let locations: string[] = [];
  try {
    locations = (await getStorefrontSummary()).locations;
  } catch {
    locations = [];
  }

  return (
    <div className="auth-shell relative flex min-h-screen flex-col overflow-hidden bg-[#0A1115] text-ink">
      {/* Atmospheric background */}
      <div className="pointer-events-none absolute inset-0" aria-hidden="true">
        <div className="absolute inset-0 bg-[radial-gradient(circle_at_76%_46%,rgba(0,155,129,0.20),transparent_52%)]" />
        <div className="absolute inset-0 bg-[radial-gradient(circle_at_8%_10%,rgba(0,187,149,0.08),transparent_38%)]" />
        <div
          className="absolute inset-0 opacity-[0.12]"
          style={{
            backgroundImage:
              'linear-gradient(to right, rgba(255,255,255,0.06) 1px, transparent 1px), linear-gradient(to bottom, rgba(255,255,255,0.06) 1px, transparent 1px)',
            backgroundSize: '64px 64px',
            maskImage: 'radial-gradient(ellipse 72% 60% at 55% 45%, black 15%, transparent 78%)',
            WebkitMaskImage: 'radial-gradient(ellipse 72% 60% at 55% 45%, black 15%, transparent 78%)',
          }}
        />
      </div>

      {/* Top bar */}
      <header className="relative z-20 flex h-[72px] shrink-0 items-center justify-between px-5 sm:px-8 lg:px-12">
        <div className="flex items-center gap-4 sm:gap-6">
          <Link href="/" className="group inline-flex items-center gap-2.5" aria-label="Swappy Hosting — home">
            <LogoMark className="transition-transform duration-300 group-hover:-translate-y-0.5" />
            <span className="flex flex-col leading-none">
              <span className="font-display text-[16px] font-bold tracking-[-0.03em] text-white">Swappy</span>
              <span className="mt-1 text-[8px] font-bold uppercase tracking-[0.32em] text-[#7fa79a]">Hosting</span>
            </span>
          </Link>
          <Link href="/" className="inline-flex items-center gap-1.5 rounded-full border border-white/10 bg-white/[0.03] px-3 py-1.5 text-xs font-semibold text-[#cfe9e0] transition hover:border-[#00BB95]/50 hover:text-white">
            <ArrowLeft className="h-3.5 w-3.5" /> Back
          </Link>
        </div>
        <details className="group relative">
          <summary className="flex h-10 w-10 cursor-pointer list-none items-center justify-center rounded-xl border border-white/10 bg-white/[0.04] text-white/85 transition hover:border-[#00BB95]/50 hover:text-white" aria-label="Open menu">
            <Menu className="h-[18px] w-[18px]" />
          </summary>
          <div className="absolute right-0 z-30 mt-2 w-52 rounded-2xl border border-white/10 bg-[#0d191c] p-2 shadow-2xl">
            {[
              { href: '/', label: 'Home' },
              { href: '/products', label: 'Products' },
              { href: '/pricing', label: 'Pricing' },
              { href: '/#faq', label: 'Support & FAQ' },
              { href: '/login', label: 'Sign in' },
              { href: '/register', label: 'Create account' },
            ].map((item) => (
              <Link key={item.href} href={item.href} className="block rounded-xl px-3 py-2 text-sm font-semibold text-[#cfe9e0] transition hover:bg-white/[0.06] hover:text-white">
                {item.label}
              </Link>
            ))}
          </div>
        </details>
      </header>

      {/* Main scene */}
      <main id="main-content" className="relative z-10 mx-auto grid w-full max-w-[1280px] flex-1 grid-cols-1 items-center gap-8 px-5 pb-10 pt-2 sm:px-8 lg:grid-cols-[minmax(0,0.94fr)_minmax(0,1.06fr)] lg:gap-8 lg:px-12">
        <div className="relative order-2 w-full min-w-0 max-w-[460px] justify-self-center lg:order-1 lg:justify-self-start">
          <p className="inline-flex items-center gap-2 rounded-full border border-[#00BB95]/25 bg-[#009B81]/10 px-3 py-1 text-[10px] font-bold uppercase tracking-[0.24em] text-[#5ee6cb]">
            <span className="h-1.5 w-1.5 rounded-full bg-[#00BB95]" /> Ecosystem
          </p>
          <h1 className="mt-4 break-words font-display text-[31px] font-extrabold leading-[0.98] tracking-[-0.04em] text-white min-[400px]:text-[38px] sm:text-[42px] xl:text-[46px]">
            LET&apos;S CONNECT
            <br />
            <span className="bg-gradient-to-r from-[#00BB95] via-[#47e6c6] to-[#bff8ea] bg-clip-text text-transparent">WITH OUR SPHERE</span>
          </h1>
          <p className="mt-4 max-w-md text-sm leading-relaxed text-[#8fa9a8]">
            One secure account for your VPS, RDP and game servers. Sign in to manage services, invoices, wallet and support in one place.
          </p>
          <div className="mt-6 rounded-[26px] border border-white/10 bg-white/[0.03] p-1.5 shadow-[0_40px_90px_-40px_rgba(0,0,0,0.9)] backdrop-blur-xl">
            <div className="rounded-[22px] bg-[#0d171a] p-1">{children}</div>
          </div>
        </div>

        <div className="relative order-1 flex h-[260px] w-full min-w-0 flex-col items-center justify-center overflow-hidden sm:h-[340px] lg:order-2 lg:h-[560px]">
          <div className="pointer-events-none absolute inset-0 rounded-full bg-[#009B81]/20 blur-[100px]" aria-hidden="true" />
          <GlobeScene
            locations={locations}
            className="relative z-10 h-full w-full"
            ariaLabel={`Swappy Hosting network globe showing ${locations.length} configured server locations`}
          />
          <div className="pointer-events-none relative z-10 -mt-4 max-w-xs text-center lg:absolute lg:bottom-3 lg:left-1/2 lg:mt-0 lg:-translate-x-1/2">
            <p className="font-display text-sm font-bold tracking-tight text-white/95 sm:text-base">The Future Through Our</p>
            <p className="text-xs font-bold uppercase tracking-[0.3em] text-[#3fe0c2] sm:text-sm">Sphere Technology</p>
          </div>
        </div>
      </main>

      <footer className="relative z-10 border-t border-white/[0.06] px-5 py-4 text-center text-[11px] text-[#6f8a8c]">
        © {new Date().getFullYear()} Swappy Hosting. All rights reserved.
      </footer>
    </div>
  );
}
