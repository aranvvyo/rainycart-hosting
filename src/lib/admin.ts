import 'server-only';
import { redirect } from 'next/navigation';
import { can, canAccessAdmin, getViewer } from './auth';
import type { PermissionKey } from './constants';

export const ADMIN_SECTION_PERMISSIONS: Record<string, PermissionKey | null> = {
  admins: 'admins.manage',
  refunds: 'orders.manage',
  health: 'logs.view',
  customers: 'customers.manage',
  orders: 'orders.manage',
  products: 'products.manage',
  'vps-rdp': 'products.manage',
  'game-servers': 'products.manage',
  suppliers: 'suppliers.manage',
  pterodactyl: 'suppliers.manage',
  soulixer: 'customers.manage',
  gateways: 'payments.manage',
  crypto: 'payments.manage',
  'payment-maintenance': 'payments.manage',
  'price-sync': 'settings.manage',
  currency: 'settings.manage',
  transactions: 'payments.manage',
  invoices: 'invoices.manage',
  coupons: 'coupons.manage',
  affiliates: 'affiliates.manage',
  resellers: 'resellers.manage',
  wallets: 'wallets.manage',
  tickets: 'tickets.manage',
  notifications: 'customers.manage',
  'api-logs': 'logs.view',
  webhooks: 'logs.view',
  activity: 'logs.view',
  reports: 'reports.view',
  settings: 'settings.manage',
};

/** Guards an admin page. Redirects guests to login and non-staff users to their dashboard. */
export async function requireAdminPage() {
  const viewer = await getViewer();
  if (!viewer) redirect('/staff-login?next=/admin');
  if (!canAccessAdmin(viewer)) redirect('/dashboard');
  return viewer;
}

export function canViewSection(viewer: Awaited<ReturnType<typeof getViewer>>, section: string): boolean {
  if (!viewer) return false;
  const perm = ADMIN_SECTION_PERMISSIONS[section];
  if (perm === null) return true;
  if (!perm) return false;
  // Administrator account management is Super Admin only.
  if (section === 'admins') return viewer.role.key === 'SUPER_ADMIN' && can(viewer, perm);
  return can(viewer, perm);
}

export function adminPermissions(viewer: NonNullable<Awaited<ReturnType<typeof getViewer>>>): string[] {
  if (viewer.role.key === 'SUPER_ADMIN') return ['*'];
  // Team & Access is hidden and blocked for ordinary Admins even if the legacy permission row exists.
  return viewer.role.permissions.map((p) => p.permission.key).filter((key) => key !== 'admins.manage');
}
