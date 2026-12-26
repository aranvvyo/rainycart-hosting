import Link from 'next/link';
import { ArrowLeft, Menu, ShieldCheck, Sparkles, Zap } from 'lucide-react';
import { GlobeScene } from '@/components/globe-scene';
import { LogoMark } from '@/components/logo';
import { getStorefrontSummary } from '@/lib/catalog';

/**
 * Authentication shell: deep black scene, atmospheric globe built from real catalog locations
 * and the auth form in a glass card. The page itself always stays dark to match the brand scene;
 * the form card follows the user's selected light/dark theme for readable inputs.
 */
export default async function AuthLayout({ children }: { children: React.ReactNode }) {
  let locations: string[] = [];
  try {
    locations = (await getStorefrontSummary()).locations;
  } catch {
    locations = [];
  }

  return (
    <div className="relative min-h-screen overflow-hidden bg-[#020506] text-white">
      {/* Atmospheric background */}
      <div className="pointer-events-none absolute inset-0" aria-hidden="true">
        <div className="absolute inset-0 bg-[radial-gradient(circle_at_62%_46%,rgba(22,120,110,0.24),transparent_55%)]" />
        <div className="absolute inset-0 bg-[radial-gradient(circle_at_10%_8%,rgba(40,180,130,0.1),transparent_40%)]" />
        <div
          className="absolute inset-0 opacity-[0.14]"
          style={{
            backgroundImage:
              'linear-gradient(to right, rgba(255,255,255,0.07) 1px, transparent 1px), linear-gradient(to bottom, rgba(255,255,255,0.07) 1px, transparent 1px)',
            backgroundSize: '64px 64px',
            maskImage: 'radial-gradient(ellipse 70% 60% at 50% 45%, black 20%, transparent 78%)',
            WebkitMaskImage: 'radial-gradient(ellipse 70% 60% at 50% 45%, black 20%, transparent 78%)',
          }}
        />
        <div className="absolute inset-x-0 top-0 h-px bg-gradient-to-r from-transparent via-[#2ad0a0]/40 to-transparent" />
        <div className="absolute inset-x-0 bottom-0 h-px bg-gradient-to-r from-transparent via-[#2ad0a0]/25 to-transparent" />
      </div>

      {/* Top bar */}
      <header className="relative z-20 flex h-[76px] items-center justify-between px-5 sm:px-8">
        <Link href="/" className="group inline-flex items-center gap-2.5" aria-label="Swappy Hosting — home">
          <LogoMark className="transition-transform duration-300 group-hover:-translate-y-0.5" />
          <span className="flex flex-col leading-none">
            <span className="font-display text-[17px] font-bold tracking-[-0.03em] text-white">Swappy</span>
            <span className="mt-1 text-[8.5px] font-bold uppercase tracking-[0.32em] text-[#7fa79a]">Hosting</span>
          </span>
        </Link>
        <div className="flex items-center gap-5">
          <span className="hidden text-xs font-semibold tracking-wide text-[#cfe9e0] sm:inline">Innovation Lab</span>
          <details className="group relative">
            <summary className="flex h-10 w-10 cursor-pointer list-none items-center justify-center rounded-xl border border-white/10 bg-white/[0.04] text-white/85 transition hover:border-[#42e2b3]/50 hover:text-white" aria-label="Open menu">
              <Menu className="h-[18px] w-[18px]" />
            </summary>
            <div className="absolute right-0 z-30 mt-2 w-52 rounded-2xl border border-white/10 bg-[#07110f] p-2 shadow-2xl">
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
              <div className="my-1.5 h-px bg-white/10" />
              <Link href="/" className="flex items-center gap-2 rounded-xl px-3 py-2 text-sm font-semibold text-[#8fb3a6] transition hover:bg-white/[0.06] hover:text-white">
                <ArrowLeft className="h-3.5 w-3.5" /> Back to site
              </Link>
            </div>
          </details>
        </div>
      </header>

      {/* Main scene */}
      <main id="main-content" className="relative z-10 mx-auto grid w-full max-w-[1320px] items-center gap-8 px-5 pb-16 pt-2 sm:px-8 lg:grid-cols-[minmax(0,0.92fr)_minmax(0,1.08fr)] lg:gap-6 lg:pb-10 lg:pt-0">
        <div className="relative order-2 w-full max-w-[470px] justify-self-center lg:order-1 lg:justify-self-start">
          <div className="mb-6 hidden lg:block">
            <p className="text-[11px] font-bold uppercase tracking-[0.3em] text-[#6fe0c0]">Swappy Hosting · Innovation Lab</p>
            <h2 className="mt-3 text-balance font-display text-[44px] font-extrabold leading-[0.98] tracking-[-0.05em] text-white xl:text-[54px]">
              Connected
              <br />
              <span className="bg-gradient-to-r from-white via-[#c8fff0] to-[#5be6c2] bg-clip-text text-transparent">&amp; Security.</span>
            </h2>
            <p className="mt-4 max-w-sm text-sm leading-relaxed text-[#8fa9a0]">
              One secure account for your VPS, RDP and game servers. Real-time infrastructure, verified payments and support that reads the logs.
            </p>
            <div className="mt-5 flex flex-wrap gap-x-5 gap-y-2 text-[11px] font-semibold text-[#a8c7ba]">
              <span className="inline-flex items-center gap-1.5"><Zap className="h-3.5 w-3.5 text-[#5be6c2]" /> Instant provisioning</span>
              <span className="inline-flex items-center gap-1.5"><ShieldCheck className="h-3.5 w-3.5 text-[#5be6c2]" /> OTP-protected sign in</span>
              <span className="inline-flex items-center gap-1.5"><Sparkles className="h-3.5 w-3.5 text-[#5be6c2]" /> 5 currencies</span>
            </div>
          </div>
          <div className="rounded-[26px] border border-white/10 bg-white/[0.03] p-1.5 shadow-[0_40px_90px_-40px_rgba(0,0,0,0.9)] backdrop-blur-xl">
            <div className="rounded-[22px] bg-bg/95 p-1">{children}</div>
          </div>
        </div>

        <div className="relative order-1 h-[280px] w-full sm:h-[380px] lg:order-2 lg:h-[640px]">
          <div className="pointer-events-none absolute inset-0 rounded-full bg-[#0d6b5f]/20 blur-[100px]" aria-hidden="true" />
          <GlobeScene locations={locations} className="relative z-10" ariaLabel={`Swappy Hosting network globe showing ${locations.length} configured server locations`} />
        </div>
      </main>
    </div>
  );
}
