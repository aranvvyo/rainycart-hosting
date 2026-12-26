// Shared RBAC defaults. Used by the development seed and the production role initialiser.
// Changing these values does NOT alter existing rows; production init only creates missing rows.

export const ROLES: { key: string; name: string; description: string; isStaff: boolean }[] = [
  { key: 'SUPER_ADMIN', name: 'Super Admin', description: 'Full access to every module and setting.', isStaff: true },
  { key: 'ADMIN', name: 'Administrator', description: 'Manages customers, products, payments and infrastructure.', isStaff: true },
  { key: 'SUPPORT', name: 'Support Staff', description: 'Handles tickets and customer assistance.', isStaff: true },
  { key: 'BILLING', name: 'Billing Staff', description: 'Handles invoices, payments, wallets and coupons.', isStaff: true },
  { key: 'RESELLER', name: 'Reseller', description: 'Approved reseller with API access.', isStaff: false },
  { key: 'CUSTOMER', name: 'Customer', description: 'Standard hosting customer.', isStaff: false },
];

export const PERMISSIONS: Record<string, string> = {
  'admin.access': 'Open the admin control center',
  'admins.manage': 'Invite, activate, suspend and revoke administrator accounts',
  'customers.manage': 'View and manage customer accounts',
  'products.manage': 'Create and edit products, plans and pricing',
  'suppliers.manage': 'Configure suppliers and Pterodactyl panels',
  'payments.manage': 'Configure gateways and review payments',
  'orders.manage': 'View, retry and update orders',
  'invoices.manage': 'Issue, void and refund invoices',
  'coupons.manage': 'Create and edit coupons',
  'affiliates.manage': 'Approve affiliates and commissions',
  'wallets.manage': 'Adjust customer wallets',
  'tickets.manage': 'Reply to and close support tickets',
  'settings.manage': 'Change store settings',
  'resellers.manage': 'Approve resellers and set limits',
  'reports.view': 'View financial and usage reports',
  'logs.view': 'View API, webhook and activity logs',
};

export const ROLE_PERMISSIONS: Record<string, string[]> = {
  SUPER_ADMIN: Object.keys(PERMISSIONS),
  ADMIN: Object.keys(PERMISSIONS),
  SUPPORT: ['admin.access', 'customers.manage', 'tickets.manage', 'reports.view', 'logs.view'],
  BILLING: ['admin.access', 'customers.manage', 'orders.manage', 'invoices.manage', 'payments.manage', 'wallets.manage', 'coupons.manage', 'reports.view'],
  RESELLER: [],
  CUSTOMER: [],
};
