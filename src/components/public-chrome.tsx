'use client';

import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { useEffect, useState } from 'react';
import { ArrowRight, LayoutDashboard, Menu, X } from 'lucide-react';
import { Logo } from '@/components/logo';
import { CurrencySelector, ThemeToggle } from '@/components/nav-controls';
import { buttonClass } from '@/components/ui';
import { cn } from '@/lib/utils';

const LINKS = [
  { href: '/', label: 'Home' },
  { href: '/products', label: 'Products' },
  { href: '/pricing', label: 'Pricing' },
  { href: '/#locations', label: 'Locations' },
  { href: '/reseller', label: 'Reseller' },
];

export function PublicNav({
  viewer,
}: {
  viewer: { loggedIn: boolean; name?: string; isStaff?: boolean; staffHref?: string } | null;
}) {
  const pathname = usePathname();
  const [open, setOpen] = useState(false);
  const [scrolled, setScrolled] = useState(false);

  useEffect(() => {
    const onScroll = () => setScrolled(window.scrollY > 12);
    onScroll();
    window.addEventListener('scroll', onScroll, { passive: true });
    return () => window.removeEventListener('scroll', onScroll);
  }, []);
  useEffect(() => {
    setOpen(false);
  }, [pathname]);
  useEffect(() => {
    document.body.style.overflow = open ? 'hidden' : '';
    return () => {
      document.body.style.overflow = '';
    };
  }, [open]);

  const isActive = (href: string) => {
    if (href === '/') return pathname === '/';
    if (href.startsWith('/#')) return false;
    return pathname === href || pathname.startsWith(`${href}/`);
  };
  const dashboardHref = viewer?.isStaff && viewer.staffHref ? viewer.staffHref : '/dashboard';

  return (
    <header
      className="sticky top-0 z-50 w-full"
    >
      <div className="container-x py-1.5">
      <div
        className={cn(
          'flex h-[60px] items-center justify-between gap-4 rounded-2xl border border-white/10 bg-surface/55 px-3 backdrop-blur-xl transition-[box-shadow,background-color,border-color] duration-300 sm:px-4 motion-reduce:transition-none',
          scrolled ? 'border-line/70 bg-surface/75 shadow-lift' : 'shadow-soft'
        )}
      >
        <Logo />
        <nav className="hidden items-center gap-1 lg:flex" aria-label="Main navigation">
          {LINKS.map((link) => (
            <Link
              key={link.href}
              href={link.href}
              className={cn(
                'relative rounded-lg px-3.5 py-2 text-sm font-semibold transition-colors',
                isActive(link.href) ? 'text-ink' : 'text-muted hover:text-ink'
              )}
            >
              {link.label}
              {isActive(link.href) && <span className="absolute inset-x-3.5 -bottom-[1px] h-[2px] rounded-full bg-brand" />}
            </Link>
          ))}
        </nav>
        <div className="flex items-center gap-2">
          <div className="hidden items-center gap-2 sm:flex">
            <CurrencySelector />
            <ThemeToggle />
          </div>
          {viewer?.loggedIn ? (
            <Link href={dashboardHref} className={buttonClass('primary', 'md', 'hidden sm:inline-flex')}>
              <LayoutDashboard className="h-4 w-4" strokeWidth={2.2} />
              Dashboard
            </Link>
          ) : (
            <>
              <Link href="/login" className="hidden rounded-lg px-3 py-2 text-sm font-semibold text-muted transition-colors hover:text-ink md:inline-flex">
                Sign in
              </Link>
              <Link href="/pricing" className={buttonClass('primary', 'md', 'hidden sm:inline-flex')}>
                Get started
                <ArrowRight className="h-4 w-4" strokeWidth={2.2} />
              </Link>
            </>
          )}
          <button
            type="button"
            onClick={() => setOpen((value) => !value)}
            aria-label={open ? 'Close menu' : 'Open menu'}
            aria-expanded={open}
            className="inline-flex h-10 w-10 items-center justify-center rounded-xl border border-line bg-card text-ink transition active:scale-95 lg:hidden"
          >
            {open ? <X className="h-5 w-5" /> : <Menu className="h-5 w-5" />}
          </button>
        </div>
      </div>
      </div>

      {/* Mobile drawer */}
      <div
        className={cn(
          'fixed inset-x-0 top-[72px] z-40 h-[calc(100dvh-72px)] overflow-y-auto border-t border-line bg-bg/98 backdrop-blur-xl transition-all duration-300 lg:hidden',
          open ? 'pointer-events-auto translate-y-0 opacity-100' : 'pointer-events-none -translate-y-3 opacity-0'
        )}
        aria-hidden={!open}
      >
        <nav className="container-x flex flex-col gap-1 py-6" aria-label="Mobile navigation">
          {LINKS.map((link, index) => (
            <Link
              key={link.href}
              href={link.href}
              onClick={() => setOpen(false)}
              style={{ transitionDelay: open ? `${index * 35}ms` : '0ms' }}
              className={cn(
                'flex items-center justify-between rounded-xl px-4 py-3.5 font-display text-lg font-semibold transition-all',
                open ? 'translate-y-0 opacity-100' : 'translate-y-2 opacity-0',
                isActive(link.href) ? 'bg-brand-soft text-ink' : 'text-muted hover:bg-elevated hover:text-ink'
              )}
            >
              {link.label}
              <ArrowRight className="h-4 w-4 text-brand" />
            </Link>
          ))}
          <div className="my-4 flex items-center justify-between gap-2 border-y border-line py-4">
            <CurrencySelector />
            <ThemeToggle withLabel />
          </div>
          {viewer?.loggedIn ? (
            <Link href={dashboardHref} onClick={() => setOpen(false)} className={buttonClass('primary', 'lg', 'mt-1 w-full')}>
              <LayoutDashboard className="h-4 w-4" />
              Open dashboard
            </Link>
          ) : (
            <div className="mt-1 grid grid-cols-2 gap-3">
              <Link href="/login" onClick={() => setOpen(false)} className={buttonClass('secondary', 'lg')}>
                Sign in
              </Link>
              <Link href="/register" onClick={() => setOpen(false)} className={buttonClass('primary', 'lg')}>
                Get started
              </Link>
            </div>
          )}
        </nav>
      </div>
    </header>
  );
}
