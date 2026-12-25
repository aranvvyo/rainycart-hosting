'use client';

import type { ReactNode } from 'react';
import { Boxes, Code2, Globe2, LayoutDashboard, Store } from 'lucide-react';
import { AppShell, type ShellNavGroup, type ShellNavItem, type ShellUser } from '@/components/app-shell';

const nav: ShellNavGroup[] = [
  {
    title: 'Reseller',
    items: [
      { href: '/reseller/dashboard', label: 'Dashboard', icon: LayoutDashboard, exact: true },
      { href: '/reseller/docs', label: 'API Docs', icon: Code2 },
      { href: '/reseller', label: 'Reseller Program', icon: Globe2 },
      { href: '/dashboard', label: 'Customer Dashboard', icon: Store },
    ],
  },
];

const bottom: ShellNavItem[] = [
  { href: '/reseller/dashboard', label: 'Dashboard', icon: LayoutDashboard, exact: true },
  { href: '/reseller/docs', label: 'Docs', icon: Code2 },
  { href: '/dashboard/services', label: 'Services', icon: Store },
  { href: '/reseller', label: 'Program', icon: Globe2 },
];

export function ResellerShell({ user, unreadCount, children }: { user: ShellUser; unreadCount: number; children: ReactNode }) {
  return (
    <AppShell
      nav={nav}
      user={user}
      unreadCount={unreadCount}
      brandHref="/reseller/dashboard"
      notificationsHref="/dashboard/notifications"
      bottomNav={bottom}
      banner={<div className="flex items-center gap-1.5 text-xs font-semibold text-brand"><Boxes className="h-3.5 w-3.5" /> Reseller workspace · wholesale pricing applies to API orders paid from your reseller wallet</div>}
    >
      {children}
    </AppShell>
  );
}
