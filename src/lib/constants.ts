export const CURRENCIES = {
  USD: { symbol: '$', name: 'US Dollar', locale: 'en-US', decimals: 2 },
  EUR: { symbol: '€', name: 'Euro', locale: 'de-DE', decimals: 2 },
  INR: { symbol: '₹', name: 'Indian Rupee', locale: 'en-IN', decimals: 2 },
  PKR: { symbol: '₨', name: 'Pakistani Rupee', locale: 'en-PK', decimals: 2 },
  BDT: { symbol: '৳', name: 'Bangladeshi Taka', locale: 'en-BD', decimals: 2 },
} as const;

export type CurrencyCode = keyof typeof CURRENCIES;
export const CURRENCY_CODES = Object.keys(CURRENCIES) as CurrencyCode[];

export const BILLING_CYCLES = {
  HOURLY: { months: 1 / 730, hours: 1, label: 'Hourly', short: '1 hr' },
  DAILY: { months: 1 / 30, hours: 24, label: 'Daily', short: '1 day' },
  MONTHLY: { months: 1, hours: 730, label: 'Monthly', short: '1 mo' },
  QUARTERLY: { months: 3, hours: 2190, label: 'Quarterly', short: '3 mo' },
  SEMIANNUAL: { months: 6, hours: 4380, label: 'Semiannual', short: '6 mo' },
  ANNUAL: { months: 12, hours: 8760, label: 'Annual', short: '12 mo' },
} as const;

export type BillingCycleCode = keyof typeof BILLING_CYCLES;
/** Cycles shown by the storefront UI. Keep this list stable so the frontend contract does not change. */
export const BILLING_CYCLE_CODES: BillingCycleCode[] = ['MONTHLY', 'QUARTERLY', 'SEMIANNUAL', 'ANNUAL'];
/** All cycles the backend accepts (hourly/daily only when a product enables them). */
export const ALL_BILLING_CYCLE_CODES: BillingCycleCode[] = ['HOURLY', 'DAILY', 'MONTHLY', 'QUARTERLY', 'SEMIANNUAL', 'ANNUAL'];

export type ProductCategoryCode =
  | 'RDP'
  | 'LINUX_VPS'
  | 'WINDOWS_VPS'
  | 'DEDICATED'
  | 'GAME_SERVER'
  | 'MINECRAFT'
  | 'CUSTOM';

export const CATEGORIES: Record<
  ProductCategoryCode,
  { label: string; short: string; description: string; accent: string }
> = {
  RDP: {
    label: 'Windows RDP',
    short: 'RDP',
    description: 'Full Windows desktops in the cloud. Admin access, fast NVMe storage and a dedicated IPv4.',
    accent: 'from-sky-400/20 to-transparent',
  },
  LINUX_VPS: {
    label: 'Linux VPS',
    short: 'Linux VPS',
    description: 'KVM virtual servers with root access. Pick Ubuntu, Debian, AlmaLinux or Rocky Linux.',
    accent: 'from-brand/20 to-transparent',
  },
  WINDOWS_VPS: {
    label: 'Windows VPS',
    short: 'Windows VPS',
    description: 'Windows Server with RDP access for business apps, trading tools and remote teams.',
    accent: 'from-indigo-400/20 to-transparent',
  },
  DEDICATED: {
    label: 'Dedicated Servers',
    short: 'Dedicated',
    description: 'Bare-metal machines for heavy workloads. Full CPU, RAM and storage with zero noisy neighbours.',
    accent: 'from-amber-400/20 to-transparent',
  },
  GAME_SERVER: {
    label: 'Game Servers',
    short: 'Game',
    description: 'Low-latency game servers with a modern game panel. Deploy modpacks, communities and friend groups in minutes.',
    accent: 'from-fuchsia-400/20 to-transparent',
  },
  MINECRAFT: {
    label: 'Minecraft Hosting',
    short: 'Minecraft',
    description: 'Java, Bedrock, Paper, Purpur, Fabric, Forge and Spigot. One-click install and full console access.',
    accent: 'from-emerald-400/20 to-transparent',
  },
  CUSTOM: {
    label: 'Custom Solutions',
    short: 'Custom',
    description: 'Need a cluster, a specific OS or a custom panel setup? Our engineers will design it with you.',
    accent: 'from-rose-400/20 to-transparent',
  },
};

export const ROLE_KEYS = ['SUPER_ADMIN', 'ADMIN', 'SUPPORT', 'BILLING', 'RESELLER', 'CUSTOMER'] as const;
export type RoleKey = (typeof ROLE_KEYS)[number];

export const PERMISSION_KEYS = [
  'admin.access',
  'admins.manage',
  'customers.manage',
  'products.manage',
  'suppliers.manage',
  'payments.manage',
  'orders.manage',
  'invoices.manage',
  'coupons.manage',
  'affiliates.manage',
  'wallets.manage',
  'tickets.manage',
  'settings.manage',
  'resellers.manage',
  'reports.view',
  'logs.view',
] as const;
export type PermissionKey = (typeof PERMISSION_KEYS)[number];

export const ROLE_PERMISSIONS: Record<RoleKey, PermissionKey[]> = {
  SUPER_ADMIN: [...PERMISSION_KEYS],
  ADMIN: [...PERMISSION_KEYS],
  SUPPORT: ['admin.access', 'customers.manage', 'tickets.manage', 'reports.view', 'logs.view'],
  BILLING: ['admin.access', 'customers.manage', 'orders.manage', 'invoices.manage', 'payments.manage', 'wallets.manage', 'coupons.manage', 'reports.view'],
  RESELLER: [],
  CUSTOMER: [],
};

export const STAFF_ROLES: RoleKey[] = ['SUPER_ADMIN', 'ADMIN', 'SUPPORT', 'BILLING'];

export const ORDER_STATUS_LABELS: Record<string, string> = {
  PENDING_PAYMENT: 'Pending payment',
  PAID: 'Paid',
  PROVISIONING: 'Provisioning',
  ACTIVE: 'Active',
  FAILED: 'Failed',
  PROVISIONING_FAILED: 'Provisioning failed',
  SUSPENDED: 'Suspended',
  EXPIRED: 'Expired',
  CANCELLED: 'Cancelled',
  REFUNDED: 'Refunded',
};

export const SERVICE_STATUS_LABELS: Record<string, string> = {
  PENDING: 'Pending setup',
  PROVISIONING: 'Provisioning',
  ACTIVE: 'Active',
  SUSPENDED: 'Suspended',
  EXPIRED: 'Expired',
  CANCELLED: 'Cancelled',
  TERMINATED: 'Terminated',
  REINSTALLING: 'Reinstalling',
};

export const PAYMENT_STATUS_LABELS: Record<string, string> = {
  PENDING: 'Pending',
  SUCCESS: 'Paid',
  FAILED: 'Failed',
  EXPIRED: 'Expired',
  UNDERPAID: 'Underpaid',
  REFUNDED: 'Refunded',
  CANCELLED: 'Cancelled',
};

export const SUPPORTED_GATEWAYS = ['wallet', 'famgateway', 'nowpayments'] as const;
export type GatewayCode = (typeof SUPPORTED_GATEWAYS)[number];

export const LOCATION_OPTIONS = [
  'Mumbai, India',
  'Singapore',
  'Frankfurt, Germany',
  'London, UK',
  'New York, USA',
  'Dallas, USA',
];

export const OS_OPTIONS: Record<string, string[]> = {
  LINUX_VPS: ['Ubuntu 24.04 LTS', 'Ubuntu 22.04 LTS', 'Debian 12', 'AlmaLinux 9', 'Rocky Linux 9'],
  WINDOWS_VPS: ['Windows Server 2022', 'Windows Server 2019'],
  RDP: ['Windows Server 2022', 'Windows Server 2019'],
  DEDICATED: ['Ubuntu 24.04 LTS', 'Debian 12', 'Windows Server 2022', 'Proxmox VE 8'],
  GAME_SERVER: ['Minecraft Java', 'Minecraft Bedrock', 'Paper', 'Purpur', 'Fabric', 'Forge', 'Spigot', 'Custom Egg'],
  MINECRAFT: ['Minecraft Java', 'Minecraft Bedrock', 'Paper', 'Purpur', 'Fabric', 'Forge', 'Spigot'],
  CUSTOM: ['Choose with our team'],
};
