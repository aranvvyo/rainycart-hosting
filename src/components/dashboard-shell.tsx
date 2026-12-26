'use client';

import Link from 'next/link';
import type { ReactNode } from 'react';
import {
  Activity,
  BarChart3,
  Bell,
  BookOpen,
  Boxes,
  CreditCard,
  FileText,
  Gamepad2,
  Gift,
  Headphones,
  KeyRound,
  LayoutDashboard,
  LifeBuoy,
  ListOrdered,
  LogOut,
  Monitor,
  PlusCircle,
  ReceiptText,
  RefreshCw,
  Server,
  Settings,
  ShieldCheck,
  ShoppingCart,
  Tag,
  User,
  Users,
  Wallet,
} from 'lucide-react';
import { AppShell, type ShellNavGroup, type ShellNavItem, type ShellUser } from '@/components/app-shell';

const customerNav: ShellNavGroup[] = [
  {
    title: 'Hosting',
    items: [
      { href: '/dashboard', label: 'Overview', icon: LayoutDashboard, exact: true },
      { href: '/dashboard/services', label: 'My Services', icon: Server },
      { href: '/pricing', label: 'Order Services', icon: PlusCircle },
      { href: '/dashboard/orders', label: 'My Orders', icon: ListOrdered },
    ],
  },
  {
    title: 'Billing',
    items: [
      { href: '/dashboard/wallet', label: 'Wallet', icon: Wallet },
      { href: '/dashboard/transactions', label: 'Transactions', icon: ReceiptText },
      { href: '/dashboard/invoices', label: 'Invoices', icon: FileText },
      { href: '/dashboard/renewals', label: 'Renewals', icon: RefreshCw },
    ],
  },
  {
    title: 'Account',
    items: [
      { href: '/dashboard/tickets', label: 'Support Tickets', icon: LifeBuoy },
      { href: '/dashboard/affiliates', label: 'Referrals', icon: Gift },
      { href: '/dashboard/notifications', label: 'Notifications', icon: Bell },
      { href: '/dashboard/profile', label: 'Profile Settings', icon: User },
      { href: '/dashboard/security', label: 'Security', icon: ShieldCheck },
      { href: '/dashboard/settings', label: 'Preferences', icon: Settings },
    ],
  },
  {
    title: 'More',
    items: [
      { href: '/dashboard/vps-rdp', label: 'VPS / RDP', icon: Monitor },
      { href: '/dashboard/game-servers', label: 'Game Servers', icon: Gamepad2 },
      { href: '/dashboard/api-access', label: 'API Access', icon: KeyRound },
      { href: '#logout', label: 'Logout', icon: LogOut, action: 'logout' },
    ],
  },
];

const customerBottom: ShellNavItem[] = [
  { href: '/dashboard', label: 'Home', icon: LayoutDashboard, exact: true },
  { href: '/dashboard/services', label: 'Services', icon: Server },
  { href: '/dashboard/orders', label: 'Orders', icon: ListOrdered },
  { href: '/dashboard/wallet', label: 'Wallet', icon: Wallet },
];

export function DashboardShell({
  children,
  user,
  unreadCount,
  isReseller,
  isStaff,
}: {
  children: ReactNode;
  user: ShellUser;
  unreadCount: number;
  isReseller: boolean;
  isStaff: boolean;
}) {
  const nav = customerNav.map((group) => ({ ...group, items: [...group.items] }));
  if (isStaff) {
    nav[2].items.splice(nav[2].items.length - 0, 0, { href: '/admin', label: 'Admin Console', icon: ShieldCheck });
  }
  if (isReseller) {
    nav[2].items.splice(1, 0, { href: '/reseller/dashboard', label: 'Reseller Dashboard', icon: Boxes });
  }
  return (
    <AppShell
      nav={nav}
      user={user}
      unreadCount={unreadCount}
      brandHref="/dashboard"
      notificationsHref="/dashboard/notifications"
      bottomNav={customerBottom}
    >
      {children}
    </AppShell>
  );
}

/* ---------------------------- Shared quick links --------------------------- */

export function DashboardSectionLinks() {
  const links = [
    { href: '/pricing', label: 'Browse plans', icon: ShoppingCart },
    { href: '/dashboard/tickets/new', label: 'Open a ticket', icon: Headphones },
    { href: '/dashboard/wallet', label: 'Add funds', icon: Wallet },
    { href: '/reseller/docs', label: 'Reseller API docs', icon: BookOpen },
  ];
  return (
    <div className="flex flex-wrap gap-2">
      {links.map((link) => (
        <Link key={link.href} href={link.href} className="inline-flex items-center gap-2 rounded-xl border border-line bg-card px-3.5 py-2.5 text-xs font-bold text-muted transition hover:border-brand/40 hover:text-ink">
          <link.icon className="h-4 w-4 text-brand" /> {link.label}
        </Link>
      ))}
    </div>
  );
}

export { Activity, BarChart3, Bell, CreditCard, ListOrdered, Tag, Users, LogOut };
