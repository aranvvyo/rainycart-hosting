'use client';

import type { ReactNode } from 'react';
import {
  Activity, BadgePercent, BarChart3, Bell, Bitcoin, Boxes, CircleDollarSign, CreditCard, FileText, Gamepad2, Gift, Globe2, HeartPulse, LayoutDashboard, LifeBuoy, ListTree, Package, Plug, ReceiptText, RefreshCw, Server, Settings, ShieldCheck, Tag, Ticket, TrendingUp, Undo2, UserCog, Users, Wallet, Webhook, Wrench, Code2,
} from 'lucide-react';
import { AppShell, type ShellNavGroup, type ShellNavItem, type ShellUser } from '@/components/app-shell';

const groups: (ShellNavGroup & { items: (ShellNavItem & { perm?: string })[] })[] = [
  {
    title: 'Control center',
    items: [
      { href: '/admin', label: 'Overview', icon: LayoutDashboard },
      { href: '/admin/customers', label: 'Customers', icon: Users, perm: 'customers.manage' },
      { href: '/admin/team', label: 'Staff & Roles', icon: UserCog, perm: 'admins.manage' },
      { href: '/admin/orders', label: 'Orders', icon: Boxes, perm: 'orders.manage' },
      { href: '/admin/products', label: 'Products', icon: Package, perm: 'products.manage' },
      { href: '/admin/pricing', label: 'Pricing', icon: BadgePercent, perm: 'settings.manage' },
      { href: '/admin/price-sync', label: 'Price Health', icon: TrendingUp, perm: 'settings.manage' },
      { href: '/admin/homepage', label: 'Homepage Editor', icon: Globe2, perm: 'settings.manage' },
    ],
  },
  {
    title: 'Infrastructure',
    items: [
      { href: '/admin/vps-rdp', label: 'VPS / RDP Plans', icon: Server, perm: 'products.manage' },
      { href: '/admin/game-servers', label: 'Game Server Plans', icon: Gamepad2, perm: 'products.manage' },
      { href: '/admin/suppliers', label: 'Suppliers', icon: ListTree, perm: 'suppliers.manage' },
      { href: '/admin/pterodactyl', label: 'Pterodactyl Panels', icon: Plug, perm: 'suppliers.manage' },
      { href: '/admin/soulixer', label: 'Soulixer Services', icon: Server, perm: 'customers.manage' },
    ],
  },
  {
    title: 'Billing',
    items: [
      { href: '/admin/gateways', label: 'INR Payments', icon: CreditCard, perm: 'payments.manage' },
      { href: '/admin/crypto', label: 'Crypto Payments', icon: Bitcoin, perm: 'payments.manage' },
      { href: '/admin/payment-maintenance', label: 'Payment Maintenance', icon: Wrench, perm: 'payments.manage' },
      { href: '/admin/currency', label: 'Currency Rates', icon: CircleDollarSign, perm: 'settings.manage' },
      { href: '/admin/transactions', label: 'Transactions', icon: ReceiptText, perm: 'payments.manage' },
      { href: '/admin/refunds', label: 'Refunds', icon: Undo2, perm: 'orders.manage' },
      { href: '/admin/invoices', label: 'Invoices', icon: FileText, perm: 'invoices.manage' },
      { href: '/admin/coupons', label: 'Coupons', icon: Tag, perm: 'coupons.manage' },
      { href: '/admin/wallets', label: 'Wallets', icon: Wallet, perm: 'wallets.manage' },
      { href: '/admin/withdrawals', label: 'Deposits & Withdrawals', icon: Wallet, perm: 'wallets.manage' },
    ],
  },
  {
    title: 'Growth & support',
    items: [
      { href: '/admin/affiliates', label: 'Affiliates', icon: Gift, perm: 'affiliates.manage' },
      { href: '/admin/resellers', label: 'Resellers', icon: Globe2, perm: 'resellers.manage' },
      { href: '/admin/tickets', label: 'Support Tickets', icon: LifeBuoy, perm: 'tickets.manage' },
      { href: '/admin/notifications', label: 'Notifications', icon: Bell, perm: 'customers.manage' },
    ],
  },
  {
    title: 'Observability',
    items: [
      { href: '/admin/health', label: 'Service Health', icon: HeartPulse, perm: 'logs.view' },
      { href: '/admin/api-logs', label: 'API Logs', icon: Code2, perm: 'logs.view' },
      { href: '/admin/webhooks', label: 'Webhooks', icon: Webhook, perm: 'logs.view' },
      { href: '/admin/activity', label: 'Activity Logs', icon: Activity, perm: 'logs.view' },
      { href: '/admin/reports', label: 'Reports', icon: BarChart3, perm: 'reports.view' },
      { href: '/admin/settings', label: 'Settings', icon: Settings, perm: 'settings.manage' },
    ],
  },
];

const adminBottom: ShellNavItem[] = [
  { href: '/admin', label: 'Overview', icon: LayoutDashboard, exact: true },
  { href: '/admin/orders', label: 'Orders', icon: Boxes },
  { href: '/admin/tickets', label: 'Tickets', icon: Ticket },
  { href: '/admin/customers', label: 'Customers', icon: Users },
];

export function AdminShell({ children, user, unreadCount, permissions }: { children: ReactNode; user: ShellUser; unreadCount: number; permissions: string[] }) {
  const allow = (perm?: string) => !perm || permissions.includes('*') || permissions.includes(perm);
  const nav: ShellNavGroup[] = groups
    .map((group) => {
      const items: ShellNavItem[] = [];
      for (const item of group.items) {
        if (!allow(item.perm)) continue;
        const { perm: _perm, ...rest } = item;
        items.push(rest);
      }
      return { title: group.title, items };
    })
    .filter((group) => group.items.length > 0);
  return (
    <AppShell nav={nav} user={user} unreadCount={unreadCount} brandHref="/admin" notificationsHref="/admin/notifications" bottomNav={adminBottom} banner={<div className="flex items-center gap-2 text-xs font-semibold text-brand"><ShieldCheck className="h-3.5 w-3.5" /> Administrator console · every action is written to the audit log</div>}>
      {children}
    </AppShell>
  );
}

export { BadgePercent, RefreshCw, ShieldCheck };
