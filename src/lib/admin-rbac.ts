import type { AuthUser } from './auth';
import { can } from './auth';
import type { PermissionKey } from './constants';
import { fail } from './http';

/** Segment to required permission map for every /api/admin/[...path] resource. */
export const PERMISSION_FOR: Record<string, PermissionKey> = {
  admins: 'admins.manage', refunds: 'orders.manage', health: 'logs.view',
  products: 'products.manage', configurations: 'products.manage', addons: 'products.manage',
  orders: 'orders.manage', services: 'orders.manage',
  wallets: 'wallets.manage', customers: 'customers.manage',
  suppliers: 'suppliers.manage', pterodactyl: 'suppliers.manage',
  gateways: 'payments.manage', currency: 'settings.manage',
  coupons: 'coupons.manage', affiliates: 'affiliates.manage', resellers: 'resellers.manage',
  tickets: 'tickets.manage', notifications: 'customers.manage', settings: 'settings.manage',
  transactions: 'payments.manage', payments: 'payments.manage', invoices: 'invoices.manage',
  jobs: 'logs.view', webhooks: 'logs.view', 'audit-logs': 'logs.view', 'api-logs': 'logs.view', logs: 'logs.view',
  reports: 'reports.view', withdrawals: 'wallets.manage', 'reseller-keys': 'resellers.manage', cron: 'logs.view',
  diagnostics: 'settings.manage',
  pricing: 'settings.manage',
  homepage: 'settings.manage',
  soulixer: 'customers.manage',
  'payment-maintenance': 'payments.manage',
  'price-sync': 'settings.manage',
};

/** Returns a 403 response when the caller lacks the permission for the admin resource. */
export function guard(user: AuthUser, segment: string) {
  const perm = PERMISSION_FOR[segment];
  if (!perm || !can(user, perm)) return fail('You do not have permission for this action.', 403);
  // Administrator account management is reserved for Super Admins only.
  if (segment === 'admins' && user.role.key !== 'SUPER_ADMIN') {
    return fail('Only a Super Admin can manage administrator accounts.', 403);
  }
  return null;
}
