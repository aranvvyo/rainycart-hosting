'use client';

import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { useEffect, useLayoutEffect, useRef, useState, type ReactNode, type RefObject } from 'react';
import {
  Bell,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  LogOut,
  Menu,
  PanelLeftClose,
  PanelLeftOpen,
  X,
  type LucideIcon,
} from 'lucide-react';
import { Logo, LogoMark } from '@/components/logo';
import { CurrencySelector, ThemeToggle } from '@/components/nav-controls';
import { cn, initials } from '@/lib/utils';

export interface ShellNavItem {
  href: string;
  label: string;
  icon: LucideIcon;
  exact?: boolean;
  badge?: string | number;
  /** Special action instead of navigation, for example signing out. */
  action?: 'logout';
}

export interface ShellNavGroup {
  title?: string;
  items: ShellNavItem[];
}

export interface ShellUser {
  name: string;
  email: string;
  roleLabel: string;
  avatarUrl?: string | null;
  accountLinks: { href: string; label: string }[];
}

function isActive(pathname: string, item: ShellNavItem): boolean {
  if (item.exact) return pathname === item.href;
  if (item.href === '/dashboard' || item.href === '/admin' || item.href === '/reseller/dashboard') return pathname === item.href;
  return pathname === item.href || pathname.startsWith(`${item.href}/`);
}

export function AppShell({
  nav,
  user,
  unreadCount = 0,
  brandHref,
  notificationsHref = '/dashboard/notifications',
  bottomNav = [],
  banner,
  children,
  variant = 'dark',
}: {
  nav: ShellNavGroup[];
  user: ShellUser;
  unreadCount?: number;
  brandHref: string;
  notificationsHref?: string;
  bottomNav?: ShellNavItem[];
  banner?: ReactNode;
  children: ReactNode;
  variant?: 'dark' | 'light';
}) {
  const pathname = usePathname();
  const [collapsed, setCollapsed] = useState(false);
  const [mobileOpen, setMobileOpen] = useState(false);
  const [userMenu, setUserMenu] = useState(false);
  const [scrolled, setScrolled] = useState(false);
  const userMenuRef = useRef<HTMLDivElement>(null);
  const desktopNavRef = useRef<HTMLElement>(null);
  const mobileNavRef = useRef<HTMLElement>(null);
  const [indicators, setIndicators] = useState<Record<'desktop' | 'mobile', { top: number; height: number } | null>>({ desktop: null, mobile: null });

  useEffect(() => {
    setCollapsed(window.localStorage.getItem('rc_sidebar_collapsed') === '1');
  }, []);
  useEffect(() => {
    setMobileOpen(false);
    setUserMenu(false);
  }, [pathname]);
  useEffect(() => {
    document.body.style.overflow = mobileOpen ? 'hidden' : '';
    return () => {
      document.body.style.overflow = '';
    };
  }, [mobileOpen]);
  useEffect(() => {
    const onScroll = () => setScrolled(window.scrollY > 8);
    onScroll();
    window.addEventListener('scroll', onScroll, { passive: true });
    return () => window.removeEventListener('scroll', onScroll);
  }, []);
  useEffect(() => {
    if (!userMenu) return;
    const onClick = (event: MouseEvent) => {
      if (userMenuRef.current && !userMenuRef.current.contains(event.target as Node)) setUserMenu(false);
    };
    const onKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape') setUserMenu(false);
    };
    document.addEventListener('mousedown', onClick);
    document.addEventListener('keydown', onKey);
    return () => {
      document.removeEventListener('mousedown', onClick);
      document.removeEventListener('keydown', onKey);
    };
  }, [userMenu]);

  // Measure the active nav item in each sidebar so one indicator can slide between items.
  useLayoutEffect(() => {
    const measure = () => {
      const read = (ref: RefObject<HTMLElement | null>) => {
        const active = ref.current?.querySelector<HTMLElement>('[data-active="true"]');
        return active && active.offsetHeight > 0 ? { top: active.offsetTop, height: active.offsetHeight } : null;
      };
      const next = { desktop: read(desktopNavRef), mobile: read(mobileNavRef) };
      setIndicators((prev) =>
        prev.desktop?.top === next.desktop?.top && prev.desktop?.height === next.desktop?.height && prev.mobile?.top === next.mobile?.top && prev.mobile?.height === next.mobile?.height ? prev : next
      );
    };
    measure();
    window.addEventListener('resize', measure);
    return () => window.removeEventListener('resize', measure);
  }, [pathname, collapsed, mobileOpen]);

  const toggleCollapsed = () => {
    setCollapsed((current) => {
      const next = !current;
      window.localStorage.setItem('rc_sidebar_collapsed', next ? '1' : '0');
      return next;
    });
  };

  const activeItem = nav.flatMap((group) => group.items).find((item) => isActive(pathname, item));
  const title = activeItem?.label ?? 'Dashboard';

  const signOut = async () => {
    try {
      await fetch('/api/auth/logout', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: '{}' });
    } finally {
      window.location.href = '/login';
    }
  };

  const sidebarContent = (mobile: boolean) => (
    <div className="flex h-full flex-col">
      <div className={cn('flex h-[68px] shrink-0 items-center border-b border-line px-4', collapsed && !mobile ? 'justify-center px-2' : 'justify-between')}>
        {collapsed && !mobile ? (
          <Link href={brandHref} aria-label="Swappy dashboard home"><LogoMark /></Link>
        ) : (
          <Logo href={brandHref} />
        )}
        {mobile ? (
          <button type="button" onClick={() => setMobileOpen(false)} aria-label="Close navigation" className="flex h-9 w-9 items-center justify-center rounded-xl border border-line text-muted hover:text-ink">
            <X className="h-4 w-4" />
          </button>
        ) : (
          <button
            type="button"
            onClick={toggleCollapsed}
            aria-label={collapsed ? 'Expand sidebar' : 'Collapse sidebar'}
            className="hidden h-8 w-8 items-center justify-center rounded-lg border border-line bg-card text-muted transition hover:border-brand/40 hover:text-ink lg:flex"
          >
            {collapsed ? <PanelLeftOpen className="h-4 w-4" /> : <PanelLeftClose className="h-4 w-4" />}
          </button>
        )}
      </div>

      <nav ref={mobile ? mobileNavRef : desktopNavRef} aria-label="Dashboard navigation" className="no-scrollbar relative flex-1 overflow-y-auto px-3 py-4">
        <span
          aria-hidden="true"
          className={cn('pointer-events-none absolute inset-x-3 rounded-xl bg-brand shadow-[0_8px_20px_-12px_rgb(var(--brand)/0.7)] motion-safe:transition-[top,height,opacity] duration-300 ease-out', (mobile ? indicators.mobile : indicators.desktop) ? 'opacity-100' : 'opacity-0')}
          style={(mobile ? indicators.mobile : indicators.desktop) ? { top: (mobile ? indicators.mobile : indicators.desktop)!.top, height: (mobile ? indicators.mobile : indicators.desktop)!.height } : undefined}
        />
        {nav.map((group, groupIndex) => (
          <div key={group.title ?? groupIndex} className={cn(groupIndex > 0 && 'mt-5 border-t border-line pt-4')}>
            {group.title && !(collapsed && !mobile) && (
              <p className="mb-2 px-3 text-[10px] font-bold uppercase tracking-[0.18em] text-muted/80">{group.title}</p>
            )}
            <div className="space-y-1">
              {group.items.map((item) => {
                const active = isActive(pathname, item);
                const Icon = item.icon;
                const itemClass = cn(
                  'group relative flex items-center gap-3 rounded-xl px-3 py-2.5 text-sm font-semibold transition-colors duration-200 motion-safe:active:scale-[0.98]',
                  collapsed && !mobile ? 'justify-center px-2' : '',
                  active ? 'text-brand-ink' : 'text-muted hover:bg-elevated hover:text-ink'
                );
                const inner = (
                  <>
                    <Icon className="h-[18px] w-[18px] shrink-0" strokeWidth={active ? 2.3 : 1.9} />
                    {!(collapsed && !mobile) && <span className="min-w-0 flex-1 truncate">{item.label}</span>}
                    {!(collapsed && !mobile) && item.badge !== undefined && item.badge !== 0 && (
                      <span className={cn('rounded-full px-1.5 py-0.5 text-[10px] font-extrabold', active ? 'bg-black/15 text-brand-ink' : 'bg-brand-soft text-brand')}>
                        {item.badge}
                      </span>
                    )}
                    {collapsed && !mobile && item.badge !== undefined && item.badge !== 0 && (
                      <span className="absolute right-1.5 top-1.5 h-1.5 w-1.5 rounded-full bg-brand" />
                    )}
                  </>
                );
                if (item.action === 'logout') {
                  return (
                    <button
                      key={item.href + item.label}
                      type="button"
                      title={collapsed && !mobile ? item.label : undefined}
                      onClick={() => void signOut()}
                      className={cn(itemClass, 'w-full text-left hover:text-danger')}
                    >
                      {inner}
                    </button>
                  );
                }
                return (
                  <Link
                    key={item.href + item.label}
                    href={item.href}
                    data-active={active ? 'true' : undefined}
                    title={collapsed && !mobile ? item.label : undefined}
                    onClick={() => mobile && setMobileOpen(false)}
                    className={itemClass}
                  >
                    {inner}
                  </Link>
                );
              })}
            </div>
          </div>
        ))}
      </nav>

      <div className="shrink-0 border-t border-line p-3" ref={userMenuRef}>
        <div className="relative">
          {!userMenu ? (
            <button
              type="button"
              onClick={() => setUserMenu(true)}
              aria-haspopup="menu"
              aria-expanded={userMenu}
              className={cn(
                'flex w-full items-center gap-3 rounded-xl border border-line bg-card p-2.5 text-left transition hover:border-brand/40 motion-safe:active:scale-[0.98]',
                collapsed && !mobile && 'justify-center'
              )}
            >
              <span className="flex h-9 w-9 shrink-0 items-center justify-center overflow-hidden rounded-xl bg-brand-soft text-xs font-extrabold text-brand">
                {user.avatarUrl ? <img src={user.avatarUrl} alt="" className="h-full w-full object-cover" /> : initials(user.name)}
              </span>
              {!(collapsed && !mobile) && (
                <>
                  <span className="min-w-0 flex-1">
                    <span className="block truncate text-sm font-bold text-ink">{user.name}</span>
                    <span className="block truncate text-[11px] text-muted">{user.roleLabel}</span>
                  </span>
                  <ChevronDown className="h-4 w-4 shrink-0 text-muted" />
                </>
              )}
            </button>
          ) : (
            <div>
              <div className="flex items-center gap-3 rounded-xl border border-line bg-card p-2.5">
                <span className="flex h-9 w-9 shrink-0 items-center justify-center overflow-hidden rounded-xl bg-brand-soft text-xs font-extrabold text-brand">
                  {user.avatarUrl ? <img src={user.avatarUrl} alt="" className="h-full w-full object-cover" /> : initials(user.name)}
                </span>
                {!(collapsed && !mobile) && (
                  <span className="min-w-0 flex-1">
                    <span className="block truncate text-sm font-bold text-ink">{user.name}</span>
                    <span className="block truncate text-[11px] text-muted">{user.email}</span>
                  </span>
                )}
              </div>
              <div role="menu" className="mt-2 animate-fade-up space-y-0.5 rounded-xl border border-line bg-card p-1.5 shadow-lift">
                {user.accountLinks.map((link) => (
                  <Link key={link.href} href={link.href} role="menuitem" onClick={() => setUserMenu(false)} className="block rounded-lg px-3 py-2 text-sm font-semibold text-muted transition hover:bg-elevated hover:text-ink">
                    {link.label}
                  </Link>
                ))}
                <div className="my-1 h-px bg-line" />
                <button type="button" role="menuitem" onClick={() => void signOut()} className="flex w-full items-center gap-2 rounded-lg px-3 py-2 text-left text-sm font-semibold text-danger transition hover:bg-danger/10">
                  <LogOut className="h-4 w-4" /> Sign out
                </button>
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );

  return (
    <div className="nexus min-h-screen bg-bg">
      {/* Desktop sidebar */}
      <aside
        className={cn(
          'fixed inset-y-0 left-0 z-40 hidden border-r border-line bg-surface/95 backdrop-blur-xl transition-[width] duration-300 motion-reduce:transition-none lg:block',
          collapsed ? 'w-[76px]' : 'w-[268px]'
        )}
      >
        {sidebarContent(false)}
      </aside>

      {/* Mobile drawer */}
      <div className={cn('fixed inset-0 z-[70] lg:hidden', mobileOpen ? 'pointer-events-auto' : 'pointer-events-none')} aria-hidden={!mobileOpen}>
        <div
          className={cn('absolute inset-0 bg-black/60 backdrop-blur-sm transition-opacity duration-300 motion-reduce:transition-none', mobileOpen ? 'opacity-100' : 'opacity-0')}
          onClick={() => setMobileOpen(false)}
        />
        <aside
          className={cn(
            'absolute inset-y-0 left-0 w-[290px] max-w-[86vw] border-r border-line bg-surface shadow-2xl transition-transform duration-300 ease-out motion-reduce:transition-none',
            mobileOpen ? 'translate-x-0' : '-translate-x-full'
          )}
        >
          {sidebarContent(true)}
        </aside>
      </div>

      <div className={cn('flex min-h-screen flex-col transition-[padding] duration-300 motion-reduce:transition-none', collapsed ? 'lg:pl-[76px]' : 'lg:pl-[268px]')}>
        {/* Topbar */}
        <header className={cn('sticky top-0 z-30 border-b transition-all duration-300', scrolled ? 'border-line bg-bg/85 shadow-[0_8px_30px_-24px_rgba(0,0,0,0.5)] backdrop-blur-xl' : 'border-transparent bg-bg/60 backdrop-blur-sm')}>
          <div className="flex h-[68px] items-center justify-between gap-3 px-4 sm:px-6 lg:px-8">
            <div className="flex min-w-0 items-center gap-2.5">
              <button
                type="button"
                onClick={() => setMobileOpen(true)}
                aria-label="Open navigation"
                className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl border border-line bg-card text-ink transition-transform motion-safe:active:scale-95 lg:hidden"
              >
                <MenuIcon open={mobileOpen} />
              </button>
              <div className="min-w-0">
                <p className="hidden text-[10px] font-bold uppercase tracking-[0.18em] text-muted sm:block">Control center</p>
                <h1 className="truncate font-display text-[17px] font-bold tracking-tight text-ink">{title}</h1>
              </div>
            </div>
            <div className="flex items-center gap-2">
              <div className="hidden sm:block"><CurrencySelector compact /></div>
              <ThemeToggle />
              <Link
                href={notificationsHref}
                aria-label={`Notifications${unreadCount > 0 ? `, ${unreadCount} unread` : ''}`}
                className="relative inline-flex h-10 w-10 items-center justify-center rounded-xl border border-line bg-card text-muted transition hover:border-brand/40 hover:text-ink"
              >
                <Bell className="h-[17px] w-[17px]" />
                {unreadCount > 0 && (
                  <span className="absolute -right-1 -top-1 flex h-5 min-w-5 items-center justify-center rounded-full border-2 border-bg bg-brand px-1 text-[9px] font-extrabold text-brand-ink">
                    {unreadCount > 99 ? '99+' : unreadCount}
                  </span>
                )}
              </Link>
            </div>
          </div>
        </header>

        {banner}

        <main id="main-content" className={cn('flex-1 px-4 pb-24 pt-5 sm:px-6 lg:px-8 lg:pb-10', bottomNav.length > 0 && 'max-lg:pb-28')}>
          <div className="mx-auto w-full max-w-[1320px]">{children}</div>
        </main>
      </div>

      {/* Mobile bottom nav */}
      {bottomNav.length > 0 && (
        <nav
          aria-label="Quick navigation"
          className="fixed inset-x-0 bottom-0 z-40 border-t border-line bg-surface/95 pb-[env(safe-area-inset-bottom)] backdrop-blur-xl lg:hidden"
        >
          <div className="grid grid-cols-5">
            {bottomNav.map((item) => {
              const active = isActive(pathname, item);
              const Icon = item.icon;
              return (
                <Link
                  key={item.href + item.label}
                  href={item.href}
                  className={cn('flex flex-col items-center justify-center gap-1 py-2.5 text-[10px] font-bold transition-colors', active ? 'text-brand' : 'text-muted')}
                >
                  <span className={cn('flex h-8 w-12 items-center justify-center rounded-xl transition-colors', active && 'bg-brand-soft')}>
                    <Icon className="h-[18px] w-[18px]" strokeWidth={active ? 2.4 : 1.9} />
                  </span>
                  {item.label}
                </Link>
              );
            })}
          </div>
        </nav>
      )}
      {/* Floating "More" button when bottom nav exists (last slot is filled by a synthetic link below) */}
      {bottomNav.length > 0 && (
        <MobileMoreButton onOpen={() => setMobileOpen(true)} hidden={mobileOpen} />
      )}
      {/* Keep brand styling consistent */}
      <span className="sr-only" data-shell-variant={variant}>
        <ChevronLeft className="hidden" />
        <ChevronRight className="hidden" />
      </span>
    </div>
  );
}

/** Hamburger that morphs into a close mark while the drawer is open. Pure CSS, no JS per frame. */
function MenuIcon({ open }: { open: boolean }) {
  return (
    <span aria-hidden="true" className="relative block h-4 w-5">
      <span className={cn('absolute left-0 top-0 h-0.5 w-5 rounded bg-current motion-safe:transition-transform duration-300 ease-out', open && 'translate-y-[7px] rotate-45')} />
      <span className={cn('absolute left-0 top-[7px] h-0.5 w-5 rounded bg-current motion-safe:transition-opacity duration-200', open && 'opacity-0')} />
      <span className={cn('absolute left-0 top-[14px] h-0.5 w-5 rounded bg-current motion-safe:transition-transform duration-300 ease-out', open && '-translate-y-[7px] -rotate-45')} />
    </span>
  );
}

function MobileMoreButton({ onOpen, hidden }: { onOpen: () => void; hidden: boolean }) {
  if (hidden) return null;
  return (
    <button
      type="button"
      onClick={onOpen}
      aria-label="Open more navigation"
      className="fixed bottom-[calc(env(safe-area-inset-bottom)+72px)] right-4 z-40 flex h-11 w-11 items-center justify-center rounded-2xl border border-brand/30 bg-card text-brand shadow-lift transition active:scale-95 lg:hidden"
    >
      <Menu className="h-5 w-5" />
    </button>
  );
}
