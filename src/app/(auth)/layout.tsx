import Link from 'next/link';
import { ArrowLeft, ShieldCheck, Sparkles, Zap } from 'lucide-react';
import { Logo } from '@/components/logo';
import { ThemeToggle } from '@/components/nav-controls';

export default function AuthLayout({ children }: { children: React.ReactNode }) {
  return (
    <div className="relative min-h-screen overflow-hidden">
      <div className="pointer-events-none absolute inset-0 -z-10" aria-hidden="true">
        <div className="grid-pattern radial-fade absolute inset-0 opacity-60" />
        <div className="absolute -right-32 top-[-10%] h-[460px] w-[460px] rounded-full bg-brand/10 blur-[110px]" />
        <div className="absolute -left-40 bottom-[-20%] h-[420px] w-[420px] rounded-full bg-brand/[0.06] blur-[110px]" />
      </div>

      <header className="container-x flex h-[76px] items-center justify-between">
        <Logo />
        <div className="flex items-center gap-2">
          <ThemeToggle />
          <Link href="/" className="inline-flex h-10 items-center gap-1.5 rounded-xl border border-line bg-card px-3.5 text-sm font-semibold text-muted transition hover:border-brand/40 hover:text-ink">
            <ArrowLeft className="h-4 w-4" /> Back to site
          </Link>
        </div>
      </header>

      <main id="main-content" className="container-x grid items-center gap-10 pb-16 pt-4 lg:grid-cols-[1.02fr_0.98fr] lg:gap-14 lg:pt-10">
        <div className="mx-auto w-full max-w-[480px] lg:mx-0 lg:justify-self-end">{children}</div>

        <aside className="relative hidden overflow-hidden rounded-[28px] border border-line bg-card p-9 shadow-lift lg:block">
          <div className="pointer-events-none absolute inset-0" aria-hidden="true">
            <div className="grid-pattern absolute inset-0 opacity-50" />
            <div className="absolute -right-20 -top-24 h-72 w-72 rounded-full bg-brand/20 blur-[90px]" />
          </div>
          <div className="relative">
            <span className="inline-flex items-center gap-2 rounded-full border border-brand/25 bg-brand-soft px-3 py-1.5 text-[11px] font-bold text-brand">
              <Sparkles className="h-3.5 w-3.5" /> One account. Every server.
            </span>
            <h2 className="mt-6 text-balance font-display text-4xl font-extrabold leading-[1.06] tracking-[-0.045em] text-ink">
              Infrastructure that feels effortless.
            </h2>
            <p className="mt-4 max-w-md text-[15px] leading-relaxed text-muted">
              Deploy VPS, RDP and game servers, track real resource usage, and pay in the currency and method that suits you.
            </p>

            <div className="mt-9 space-y-3">
              {[
                { icon: Zap, title: 'Automated game provisioning', text: 'Paid Pterodactyl orders create the panel user, server and allocation for you.' },
                { icon: ShieldCheck, title: 'Payments verified server-side', text: 'UPI payments are checked with FamGateway before any service activates.' },
                { icon: Sparkles, title: 'A dashboard worth using', text: 'Live metrics, invoices, renewals, tickets and wallet in one clean place.' },
              ].map((item) => (
                <div key={item.title} className="flex items-start gap-3.5 rounded-2xl border border-line bg-surface/70 p-4">
                  <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-brand-soft text-brand">
                    <item.icon className="h-5 w-5" strokeWidth={1.9} />
                  </span>
                  <div>
                    <p className="text-sm font-bold text-ink">{item.title}</p>
                    <p className="mt-0.5 text-xs leading-relaxed text-muted">{item.text}</p>
                  </div>
                </div>
              ))}
            </div>

            <div className="mt-9 flex items-center gap-3 rounded-2xl border border-brand/25 bg-brand-soft/60 px-4 py-3.5">
              <span className="font-display text-2xl font-extrabold text-brand">5</span>
              <p className="text-xs leading-relaxed text-muted">
                display currencies — USD, EUR, INR, PKR and BDT — with invoices that keep the currency you chose.
              </p>
            </div>
          </div>
        </aside>
      </main>
    </div>
  );
}
