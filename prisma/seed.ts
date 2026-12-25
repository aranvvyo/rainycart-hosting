import fs from 'node:fs';
import path from 'node:path';
import { PrismaClient, type BillingCycle, type ProductCategory } from '@prisma/client';
import bcrypt from 'bcryptjs';

// Load .env without extra dependencies when run directly with tsx.
if (!process.env.DATABASE_URL) {
  const envPath = path.resolve(process.cwd(), '.env');
  if (fs.existsSync(envPath)) {
    for (const line of fs.readFileSync(envPath, 'utf8').split('\n')) {
      const match = line.match(/^\s*([A-Z0-9_]+)\s*=\s*(.*)\s*$/);
      if (match && !process.env[match[1]]) {
        process.env[match[1]] = match[2].replace(/^"|"$/g, '');
      }
    }
  }
}

const prisma = new PrismaClient();

const ROLES: { key: string; name: string; description: string; isStaff: boolean }[] = [
  { key: 'SUPER_ADMIN', name: 'Super Admin', description: 'Full access to every module and setting.', isStaff: true },
  { key: 'ADMIN', name: 'Administrator', description: 'Manages customers, products, payments and infrastructure.', isStaff: true },
  { key: 'SUPPORT', name: 'Support Staff', description: 'Handles tickets and customer assistance.', isStaff: true },
  { key: 'BILLING', name: 'Billing Staff', description: 'Handles invoices, payments, wallets and coupons.', isStaff: true },
  { key: 'RESELLER', name: 'Reseller', description: 'Approved reseller with API access.', isStaff: false },
  { key: 'CUSTOMER', name: 'Customer', description: 'Standard hosting customer.', isStaff: false },
];

const PERMISSIONS: Record<string, string> = {
  'admin.access': 'Open the admin control center',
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

const ROLE_PERMISSIONS: Record<string, string[]> = {
  SUPER_ADMIN: Object.keys(PERMISSIONS),
  ADMIN: Object.keys(PERMISSIONS),
  SUPPORT: ['admin.access', 'customers.manage', 'tickets.manage', 'reports.view', 'logs.view'],
  BILLING: ['admin.access', 'customers.manage', 'orders.manage', 'invoices.manage', 'payments.manage', 'wallets.manage', 'coupons.manage', 'reports.view'],
  RESELLER: [],
  CUSTOMER: [],
};

type PlanSeed = {
  slug: string;
  name: string;
  category: ProductCategory;
  tagline: string;
  description: string;
  basePriceUsd: number;
  features: string[];
  locations: string[];
  operatingSystems: string[];
  configs: { name: string; cpuCores: number; memoryMb: number; diskMb: number; bandwidthTb: number; priceDeltaUsd: number; isDefault?: boolean }[];
  addons: { name: string; description: string; priceUsd: number }[];
  fulfillment: 'PTERODACTYL' | 'SUPPLIER' | 'MANUAL';
  featured?: boolean;
  specs: Record<string, string>;
};

const ALL_LOCATIONS = ['Mumbai, India', 'Singapore', 'Frankfurt, Germany', 'London, UK', 'New York, USA'];
const DISCOUNTS = { QUARTERLY: 5, SEMIANNUAL: 10, ANNUAL: 18 };
const GB = 1024;

const PLAN_SEEDS: PlanSeed[] = [
  {
    slug: 'linux-vps',
    name: 'Linux VPS',
    category: 'LINUX_VPS',
    tagline: 'KVM virtual servers with full root access.',
    description:
      'Production-ready Linux virtual servers on enterprise NVMe storage. Choose your distribution, pick a datacenter close to your users and scale in minutes.',
    basePriceUsd: 7.99,
    features: ['Full root SSH access', 'KVM virtualization', 'NVMe SSD storage', 'Dedicated IPv4 address', 'Free OS reinstall', '99.9% uptime target'],
    locations: ALL_LOCATIONS,
    operatingSystems: ['Ubuntu 24.04 LTS', 'Ubuntu 22.04 LTS', 'Debian 12', 'AlmaLinux 9', 'Rocky Linux 9'],
    configs: [
      { name: 'Starter', cpuCores: 1, memoryMb: 1024, diskMb: 20 * GB, bandwidthTb: 2, priceDeltaUsd: 0, isDefault: true },
      { name: 'Growth', cpuCores: 2, memoryMb: 4096, diskMb: 60 * GB, bandwidthTb: 4, priceDeltaUsd: 7 },
      { name: 'Scale', cpuCores: 4, memoryMb: 8192, diskMb: 120 * GB, bandwidthTb: 8, priceDeltaUsd: 21 },
    ],
    addons: [
      { name: 'Daily backups', description: 'Automated daily snapshots kept for 7 days.', priceUsd: 3 },
      { name: 'Managed updates', description: 'Monthly patching by our systems team.', priceUsd: 5 },
      { name: 'Extra IPv4', description: 'One additional dedicated IPv4 address.', priceUsd: 2 },
    ],
    fulfillment: 'MANUAL',
    featured: true,
    specs: { virtualization: 'KVM', storage: 'NVMe SSD', network: '1 Gbps shared uplink', panel: 'RainyCart Dashboard' },
  },
  {
    slug: 'windows-rdp',
    name: 'Windows RDP',
    category: 'RDP',
    tagline: 'A full Windows desktop in the cloud.',
    description:
      'Connect to a ready-to-use Windows Server desktop from any device. Ideal for remote work, accounting software, browsers and trading tools.',
    basePriceUsd: 14.99,
    features: ['Full Administrator RDP access', 'Windows Server 2019 or 2022', 'Dedicated IPv4 address', 'NVMe-backed storage', 'Multiple simultaneous sessions', 'Instant reset on request'],
    locations: ['Mumbai, India', 'Singapore', 'Frankfurt, Germany', 'London, UK', 'New York, USA'],
    operatingSystems: ['Windows Server 2022', 'Windows Server 2019'],
    configs: [
      { name: 'Starter', cpuCores: 2, memoryMb: 4096, diskMb: 80 * GB, bandwidthTb: 2, priceDeltaUsd: 0, isDefault: true },
      { name: 'Business', cpuCores: 4, memoryMb: 8192, diskMb: 160 * GB, bandwidthTb: 4, priceDeltaUsd: 12 },
      { name: 'Power', cpuCores: 8, memoryMb: 16384, diskMb: 320 * GB, bandwidthTb: 8, priceDeltaUsd: 38 },
    ],
    addons: [
      { name: 'Daily backups', description: 'Daily system snapshots kept for 7 days.', priceUsd: 4 },
      { name: 'Extra IPv4', description: 'One additional dedicated IPv4 address.', priceUsd: 2 },
      { name: 'Priority support', description: 'Front-of-queue ticket handling.', priceUsd: 3 },
    ],
    fulfillment: 'MANUAL',
    featured: true,
    specs: { virtualization: 'KVM', storage: 'NVMe SSD', protocol: 'RDP over TLS', sessions: 'Multi-user ready' },
  },
  {
    slug: 'windows-vps',
    name: 'Windows VPS',
    category: 'WINDOWS_VPS',
    tagline: 'Windows Server power for business workloads.',
    description:
      'A dedicated Windows Server virtual machine for applications, databases, automation and remote teams. Full administrator control with predictable monthly billing.',
    basePriceUsd: 12.99,
    features: ['Windows Server 2019 / 2022', 'Full Administrator access', 'Dedicated IPv4 address', 'NVMe SSD storage', 'RDP and PowerShell access', 'Free reinstall on request'],
    locations: ['Mumbai, India', 'Singapore', 'Frankfurt, Germany', 'London, UK', 'New York, USA'],
    operatingSystems: ['Windows Server 2022', 'Windows Server 2019'],
    configs: [
      { name: 'Standard', cpuCores: 2, memoryMb: 4096, diskMb: 80 * GB, bandwidthTb: 3, priceDeltaUsd: 0, isDefault: true },
      { name: 'Business', cpuCores: 4, memoryMb: 8192, diskMb: 160 * GB, bandwidthTb: 5, priceDeltaUsd: 12 },
      { name: 'Enterprise', cpuCores: 6, memoryMb: 16384, diskMb: 240 * GB, bandwidthTb: 8, priceDeltaUsd: 28 },
    ],
    addons: [
      { name: 'Daily backups', description: 'Daily system snapshots kept for 7 days.', priceUsd: 4 },
      { name: 'Extra IPv4', description: 'One additional dedicated IPv4 address.', priceUsd: 2 },
      { name: 'Managed updates', description: 'Monthly patching by our systems team.', priceUsd: 6 },
    ],
    fulfillment: 'MANUAL',
    specs: { virtualization: 'KVM', storage: 'NVMe SSD', access: 'RDP / PowerShell', uplink: '1 Gbps' },
  },
  {
    slug: 'dedicated-servers',
    name: 'Dedicated Servers',
    category: 'DEDICATED',
    tagline: 'Bare metal. Zero noisy neighbours.',
    description:
      'Single-tenant physical servers for heavy databases, game communities and production workloads. Full hardware access with optional management.',
    basePriceUsd: 79,
    features: ['100% dedicated hardware', 'Full IPMI / remote hands access', 'NVMe RAID storage', 'Unmetered internal traffic', 'Choice of OS or hypervisor', 'Hardware replacement SLA'],
    locations: ['Mumbai, India', 'Frankfurt, Germany', 'New York, USA'],
    operatingSystems: ['Ubuntu 24.04 LTS', 'Debian 12', 'Windows Server 2022', 'Proxmox VE 8'],
    configs: [
      { name: 'Xeon E-2288G', cpuCores: 8, memoryMb: 32768, diskMb: 2000 * GB, bandwidthTb: 20, priceDeltaUsd: 0, isDefault: true },
      { name: 'Dual Xeon Silver', cpuCores: 16, memoryMb: 65536, diskMb: 4000 * GB, bandwidthTb: 30, priceDeltaUsd: 70 },
      { name: 'EPYC 7443P', cpuCores: 24, memoryMb: 131072, diskMb: 8000 * GB, bandwidthTb: 50, priceDeltaUsd: 190 },
    ],
    addons: [
      { name: 'Fully managed', description: 'OS hardening, monitoring and patching by our team.', priceUsd: 39 },
      { name: 'Daily backups', description: 'Off-site daily backups with 14-day retention.', priceUsd: 12 },
      { name: 'Extra /29 IPv4 block', description: 'Five usable public IPv4 addresses.', priceUsd: 8 },
    ],
    fulfillment: 'MANUAL',
    specs: { hardware: 'Single tenant', storage: 'Enterprise NVMe', network: '1 Gbps unmetered option', remoteHands: 'Available' },
  },
  {
    slug: 'game-servers',
    name: 'Game Servers',
    category: 'GAME_SERVER',
    tagline: 'Low-latency servers for every community.',
    description:
      'Deploy and manage game servers on Pterodactyl with full console access, backups and one-click reinstall. Built for communities that want control.',
    basePriceUsd: 3.99,
    features: ['Pterodactyl control panel integration', 'Start, stop and restart controls', 'Live console and commands', 'Backup management', 'DDoS-filtered network', 'One-click reinstall'],
    locations: ['Mumbai, India', 'Singapore', 'Frankfurt, Germany', 'London, UK', 'New York, USA'],
    operatingSystems: ['Minecraft Java', 'Minecraft Bedrock', 'Paper', 'Purpur', 'Fabric', 'Forge', 'Spigot', 'Custom Egg'],
    configs: [
      { name: 'Squad', cpuCores: 1, memoryMb: 1024, diskMb: 10 * GB, bandwidthTb: 2, priceDeltaUsd: 0, isDefault: true },
      { name: 'Community', cpuCores: 2, memoryMb: 4096, diskMb: 30 * GB, bandwidthTb: 4, priceDeltaUsd: 5 },
      { name: 'Creator', cpuCores: 4, memoryMb: 8192, diskMb: 60 * GB, bandwidthTb: 8, priceDeltaUsd: 13 },
      { name: 'Network', cpuCores: 6, memoryMb: 16384, diskMb: 120 * GB, bandwidthTb: 12, priceDeltaUsd: 29 },
    ],
    addons: [
      { name: 'Daily backups', description: 'Five Pterodactyl backup slots instead of two.', priceUsd: 2 },
      { name: 'Extra port allocation', description: 'One additional Pterodactyl port allocation.', priceUsd: 1 },
      { name: 'Priority support', description: 'Front-of-queue ticket handling.', priceUsd: 2 },
    ],
    fulfillment: 'PTERODACTYL',
    featured: true,
    specs: { panel: 'Pterodactyl', metrics: 'Live CPU / RAM / disk / network', network: 'DDoS-filtered', backups: '2 slots included' },
  },
  {
    slug: 'minecraft-java',
    name: 'Minecraft Java Hosting',
    category: 'MINECRAFT',
    tagline: 'Java Edition, any server software you want.',
    description:
      'Run Vanilla, Paper, Purpur, Fabric, Forge or Spigot on a tuned Minecraft Java server. Install a fresh jar, invite your friends and manage everything from one clean dashboard.',
    basePriceUsd: 4.99,
    features: ['Paper, Purpur, Fabric, Forge, Spigot and Vanilla', 'Live console and one-click reinstall', 'Choose your Minecraft version', 'DDoS-filtered anycast network', 'Backup slots included', 'No setup fee'],
    locations: ['Mumbai, India', 'Singapore', 'Frankfurt, Germany', 'London, UK', 'New York, USA'],
    operatingSystems: ['Paper', 'Purpur', 'Fabric', 'Forge', 'Spigot', 'Vanilla'],
    configs: [
      { name: 'Buddy', cpuCores: 1, memoryMb: 2048, diskMb: 15 * GB, bandwidthTb: 2, priceDeltaUsd: 0, isDefault: true },
      { name: 'SMP', cpuCores: 2, memoryMb: 4096, diskMb: 35 * GB, bandwidthTb: 4, priceDeltaUsd: 5 },
      { name: 'Community', cpuCores: 4, memoryMb: 8192, diskMb: 70 * GB, bandwidthTb: 8, priceDeltaUsd: 14 },
      { name: 'Network', cpuCores: 6, memoryMb: 16384, diskMb: 140 * GB, bandwidthTb: 12, priceDeltaUsd: 32 },
    ],
    addons: [
      { name: 'Daily backups', description: 'Five Pterodactyl backup slots instead of two.', priceUsd: 2 },
      { name: 'Extra port allocation', description: 'One additional Pterodactyl port allocation.', priceUsd: 1 },
      { name: 'Priority support', description: 'Front-of-queue ticket handling.', priceUsd: 2 },
    ],
    fulfillment: 'PTERODACTYL',
    featured: true,
    specs: { software: 'Paper / Purpur / Fabric / Forge / Spigot', java: 'Java 17 / 21 eggs', panel: 'Pterodactyl', mods: 'Supported with Forge or Fabric' },
  },
  {
    slug: 'minecraft-bedrock',
    name: 'Minecraft Bedrock Hosting',
    category: 'MINECRAFT',
    tagline: 'Bedrock Edition for consoles, mobile and PC.',
    description:
      'A Bedrock Dedicated Server for cross-play with friends on Windows, Xbox, PlayStation, Switch and mobile. Manage everything from the RainyCart dashboard.',
    basePriceUsd: 3.49,
    features: ['Bedrock Dedicated Server egg', 'Cross-play with mobile and console', 'Live console and power controls', 'Automatic backups', 'DDoS-filtered network', 'One-click reinstall'],
    locations: ['Mumbai, India', 'Singapore', 'Frankfurt, Germany', 'London, UK', 'New York, USA'],
    operatingSystems: ['Minecraft Bedrock'],
    configs: [
      { name: 'Realm', cpuCores: 1, memoryMb: 1024, diskMb: 10 * GB, bandwidthTb: 2, priceDeltaUsd: 0, isDefault: true },
      { name: 'Friends', cpuCores: 2, memoryMb: 3072, diskMb: 25 * GB, bandwidthTb: 4, priceDeltaUsd: 3 },
      { name: 'Community', cpuCores: 4, memoryMb: 6144, diskMb: 50 * GB, bandwidthTb: 6, priceDeltaUsd: 9 },
    ],
    addons: [
      { name: 'Daily backups', description: 'Five Pterodactyl backup slots instead of two.', priceUsd: 2 },
      { name: 'Extra port allocation', description: 'One additional Pterodactyl port allocation.', priceUsd: 1 },
    ],
    fulfillment: 'PTERODACTYL',
    specs: { software: 'Bedrock Dedicated Server', crossplay: 'Windows, console, mobile', panel: 'Pterodactyl' },
  },
  {
    slug: 'custom-hosting',
    name: 'Custom Hosting Solutions',
    category: 'CUSTOM',
    tagline: 'Clusters, private clouds and custom stacks.',
    description:
      'Need a multi-node cluster, a specific compliance setup or a custom panel integration? Start with a scoping deposit and our engineers will design the right architecture with you.',
    basePriceUsd: 29,
    features: ['Dedicated solutions architect', 'Custom infrastructure design', 'Cluster and load balancer options', 'Migration planning', 'Priority deployment window', 'Deposit credited to your first invoice'],
    locations: ['Global — remote scoping'],
    operatingSystems: ['Custom architecture'],
    configs: [{ name: 'Architecture scoping', cpuCores: 0, memoryMb: 0, diskMb: 0, bandwidthTb: 0, priceDeltaUsd: 0, isDefault: true }],
    addons: [{ name: 'Migration assistance', description: 'Hands-on migration planning session.', priceUsd: 15 }],
    fulfillment: 'MANUAL',
    specs: { engagement: 'Remote scoping call', response: 'Within one business day', deposit: 'Credited to first invoice' },
  },
];

async function seedRoles() {
  const permissionRows = new Map<string, string>();
  for (const [key, description] of Object.entries(PERMISSIONS)) {
    const permission = await prisma.permission.upsert({ where: { key }, create: { key, description }, update: { description } });
    permissionRows.set(key, permission.id);
  }
  const roleRows = new Map<string, string>();
  for (const role of ROLES) {
    const row = await prisma.role.upsert({
      where: { key: role.key },
      create: role,
      update: { name: role.name, description: role.description, isStaff: role.isStaff },
    });
    roleRows.set(role.key, row.id);
    for (const permissionKey of ROLE_PERMISSIONS[role.key] ?? []) {
      const permissionId = permissionRows.get(permissionKey);
      if (!permissionId) continue;
      await prisma.rolePermission.upsert({
        where: { roleId_permissionId: { roleId: row.id, permissionId } },
        create: { roleId: row.id, permissionId },
        update: {},
      });
    }
  }
  return roleRows;
}

async function seedUsers(roleRows: Map<string, string>) {
  const adminEmail = (process.env.SEED_ADMIN_EMAIL || 'admin@rainycart.host').toLowerCase();
  const adminPassword = process.env.SEED_ADMIN_PASSWORD || 'RainyCart!2026';
  const demoEmail = (process.env.SEED_DEMO_EMAIL || 'demo@rainycart.host').toLowerCase();
  const demoPassword = process.env.SEED_DEMO_PASSWORD || 'RainyCart!2026';

  const admin = await prisma.user.upsert({
    where: { email: adminEmail },
    create: {
      name: 'RainyCart Admin',
      email: adminEmail,
      passwordHash: await bcrypt.hash(adminPassword, 12),
      roleId: roleRows.get('SUPER_ADMIN')!,
      emailVerifiedAt: new Date(),
      currency: 'INR',
      country: 'IN',
    },
    update: { roleId: roleRows.get('SUPER_ADMIN')!, status: 'ACTIVE' },
  });
  await prisma.wallet.upsert({ where: { userId: admin.id }, create: { userId: admin.id }, update: {} });

  const demo = await prisma.user.upsert({
    where: { email: demoEmail },
    create: {
      name: 'Aarav Sharma',
      email: demoEmail,
      passwordHash: await bcrypt.hash(demoPassword, 12),
      roleId: roleRows.get('CUSTOMER')!,
      emailVerifiedAt: new Date(),
      currency: 'INR',
      country: 'IN',
    },
    update: { roleId: roleRows.get('CUSTOMER')!, status: 'ACTIVE' },
  });
  await prisma.wallet.upsert({ where: { userId: demo.id }, create: { userId: demo.id }, update: {} });
  await prisma.affiliate.upsert({
    where: { userId: demo.id },
    create: { userId: demo.id, referralCode: 'AARAV10', commissionPercent: 10, status: 'ACTIVE', approvedAt: new Date() },
    update: {},
  });

  const resellerEmail = 'reseller@rainycart.host';
  const reseller = await prisma.user.upsert({
    where: { email: resellerEmail },
    create: {
      name: 'Nova Reseller Desk',
      email: resellerEmail,
      passwordHash: await bcrypt.hash(demoPassword, 12),
      roleId: roleRows.get('RESELLER')!,
      emailVerifiedAt: new Date(),
      currency: 'USD',
      country: 'IN',
    },
    update: { roleId: roleRows.get('RESELLER')!, status: 'ACTIVE' },
  });
  await prisma.wallet.upsert({ where: { userId: reseller.id }, create: { userId: reseller.id }, update: {} });
  await prisma.reseller.upsert({
    where: { userId: reseller.id },
    create: {
      userId: reseller.id,
      companyName: 'Nova Hosting',
      website: 'https://nova.example',
      status: 'ACTIVE',
      wholesaleDiscountPercent: 15,
      monthlyOrderLimit: 200,
      rateLimitPerMinute: 60,
      approvedAt: new Date(),
    },
    update: { status: 'ACTIVE' },
  });

  return { admin, demo, reseller };
}

async function seedCatalog() {
  const datalix = await prisma.supplier.upsert({
    where: { slug: 'datalix' },
    create: {
      name: 'Datalix',
      slug: 'datalix',
      driver: 'DATALIX',
      baseUrl: 'https://datalix.eu',
      isActive: false,
      autoProvision: false,
      notes:
        'Datalix is used as a design and product-flow reference. Automated VPS/RDP provisioning stays disabled until Datalix supplies API documentation and credentials for the adapter. VPS and RDP products currently use manual fulfillment.',
    },
    update: {},
  });

  // Keep product IDs stable across seed runs by slug.
  for (const [index, seed] of PLAN_SEEDS.entries()) {
    let product = await prisma.product.findUnique({ where: { slug: seed.slug } });
    if (!product) {
      product = await prisma.product.create({
        data: {
          slug: seed.slug,
          name: seed.name,
          category: seed.category,
          tagline: seed.tagline,
          description: seed.description,
          features: seed.features,
          basePriceUsd: seed.basePriceUsd,
          billingDiscounts: DISCOUNTS,
          locations: seed.locations,
          operatingSystems: seed.operatingSystems,
          specs: seed.specs,
          fulfillment: seed.fulfillment,
          supplierId: seed.fulfillment === 'SUPPLIER' ? datalix.id : null,
          isActive: true,
          isFeatured: Boolean(seed.featured),
          sortOrder: index,
        },
      });
    }
    // Configurations/addons are only seeded for a new catalog entry, so admin price edits survive re-seeding.
    const configCount = await prisma.productConfiguration.count({ where: { productId: product.id } });
    if (configCount === 0) {
      for (const [cIndex, config] of seed.configs.entries()) {
        await prisma.productConfiguration.create({
          data: {
            productId: product.id,
            name: config.name,
            cpuCores: config.cpuCores,
            memoryMb: config.memoryMb,
            diskMb: config.diskMb,
            bandwidthTb: config.bandwidthTb,
            priceDeltaUsd: config.priceDeltaUsd,
            isDefault: Boolean(config.isDefault),
            sortOrder: cIndex,
          },
        });
      }
    }
    const addonCount = await prisma.productAddon.count({ where: { productId: product.id } });
    if (addonCount === 0) {
      for (const [aIndex, addon] of seed.addons.entries()) {
        await prisma.productAddon.create({
          data: {
            productId: product.id,
            name: addon.name,
            description: addon.description,
            priceUsd: addon.priceUsd,
            sortOrder: aIndex,
          },
        });
      }
    }
  }

  await prisma.coupon.upsert({
    where: { code: 'WELCOME10' },
    create: {
      code: 'WELCOME10',
      description: '10% off your first RainyCart order',
      type: 'PERCENT',
      value: 10,
      minOrderUsd: 5,
      maxUses: 250,
      perUserLimit: 1,
      isActive: true,
      expiresAt: new Date(Date.now() + 180 * 86400000),
    },
    update: {},
  });
}

async function seedSettingsAndRates() {
  await prisma.settings.upsert({ where: { key: 'taxPercent' }, create: { key: 'taxPercent', value: 0 }, update: {} });
  await prisma.settings.upsert({ where: { key: 'famgateway.enabled' }, create: { key: 'famgateway.enabled', value: false }, update: {} });
  await prisma.settings.upsert({ where: { key: 'nowpayments.enabled' }, create: { key: 'nowpayments.enabled', value: false }, update: {} });
  await prisma.currencySettings.upsert({
    where: { id: 1 },
    create: { id: 1, baseCurrency: 'USD', marginPercent: 2, autoSync: true },
    update: {},
  });

  try {
    const response = await fetch('https://open.er-api.com/v6/latest/USD', { headers: { Accept: 'application/json' } });
    if (!response.ok) throw new Error(`HTTP ${response.status}`);
    const body = (await response.json()) as { result?: string; rates?: Record<string, number>; time_last_update_unix?: number };
    if (body.result !== 'success' || !body.rates) throw new Error('Invalid rate response');
    const providerUpdatedAt = body.time_last_update_unix ? new Date(body.time_last_update_unix * 1000) : new Date();
    for (const currency of ['USD', 'EUR', 'INR', 'PKR', 'BDT'] as const) {
      const rate = currency === 'USD' ? 1 : Number(body.rates[currency]);
      if (!Number.isFinite(rate) || rate <= 0) throw new Error(`Missing ${currency}`);
      await prisma.currencyRate.upsert({
        where: { currency },
        create: { currency, rateFromUsd: rate, source: 'AUTO', manualOverride: false, providerUpdatedAt },
        update: { rateFromUsd: rate, source: 'AUTO', manualOverride: false, providerUpdatedAt, fetchedAt: new Date() },
      });
    }
    await prisma.currencySettings.update({ where: { id: 1 }, data: { lastSyncedAt: new Date(), lastSyncError: null } });
    console.log('Exchange rates imported from open.er-api.com.');
  } catch (error) {
    console.warn(
      'Could not fetch exchange rates during seed. The app will retry on first page load (Admin → Currency Rates → Sync now).',
      error instanceof Error ? error.message : error
    );
  }
}

async function main() {
  const roleRows = await seedRoles();
  const { admin, demo, reseller } = await seedUsers(roleRows);
  await seedCatalog();
  await seedSettingsAndRates();
  console.log('Seed complete.');
  console.log(`  Super Admin: ${admin.email}`);
  console.log(`  Customer:    ${demo.email}`);
  console.log(`  Reseller:    ${reseller.email}`);
  console.log('  Passwords come from SEED_ADMIN_PASSWORD / SEED_DEMO_PASSWORD (defaults in .env.example).');
  console.log('  No fake orders, services, revenue or metrics are seeded.');
}

main()
  .catch((error) => {
    console.error(error);
    process.exit(1);
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
