import { NextRequest } from 'next/server';
import { z } from 'zod';
import { can, getCurrentUser, verifyCsrf, type AuthUser } from '@/lib/auth';
import { encryptSecret } from '@/lib/crypto';
import { clearRatesCache, getCurrencySettings, getEffectiveRates, syncRates } from '@/lib/currency';
import { CURRENCIES, CURRENCY_CODES, type PermissionKey } from '@/lib/constants';
import { audit, fail, getClientIp, ok, rateLimit, tooMany } from '@/lib/http';
import { notify } from '@/lib/notifications';
import { prisma } from '@/lib/prisma';
import { activateManualService, provisionOrder, ProvisioningError } from '@/lib/provisioning';
import {
  suspendHostingService,
  syncPanel,
  terminateHostingService,
  testPanelConnection,
  unsuspendHostingService,
  PterodactylError,
} from '@/lib/provisioning/pterodactyl';
import { setFamGatewayConfig, setNowPaymentsConfig, setSetting, getFamGatewayConfig, getNowPaymentsConfig } from '@/lib/settings';
import { adminAdjustWallet, processWithdrawal, postWalletMovement, serializeWithdrawal, usdToMinor, WalletError } from '@/lib/wallet';
import { reconcileFamPayments, retryFailedWebhooks } from '@/lib/payments/service';
import { retryJob, runJobs } from '@/lib/jobs';
import { DIAGNOSTIC_TARGETS, runDiagnostics, runTestEmail } from '@/lib/diagnostics';
import { invalidateCatalogCache } from '@/lib/catalog';
import { assertSafeOutboundUrl } from '@/lib/ssrf';
import { enqueueEmail } from '@/lib/email-queue';
import { refundEmail, refundRejectedEmail, ticketReplyEmail, walletEmail, withdrawalUpdateEmail } from '@/lib/email-templates';
import { processRefundRequest, RefundError } from '@/lib/refunds';
import { AdminTeamError, createAdminInvite } from '@/lib/admin-team';
import { getPricingTierConfig } from '@/lib/pricing-tiers-server';
import { sanitizeTierConfig, PRICING_TIER_IDS } from '@/lib/pricing-tiers';
import { getHomepageContent } from '@/lib/homepage-server';
import { sanitizeHomepageContent } from '@/lib/homepage';
import { parseTicketAttachment } from '@/lib/ticket-files';
import { adjustCustomerBalance, decideServiceRequest, setCustomerStatus } from '@/lib/soulixer-admin';
import { assignmentActionSchema, assignServiceSchema, balanceAdjustSchema, customerStatusSchema, decisionSchema } from '@/lib/soulixer-validation';
import { SoulixerError, soulixerApi } from '@/lib/soulixer';
import { containsSupplierTerm } from '@/lib/soulixer-ops';
import { getPaymentMaintenance, setGatewayMaintenance, type MaintenanceGateway } from '@/lib/payments/maintenance';
import { approveQueuedPrice, getPriceHealth, rejectQueuedPrice, runPriceSync, setPriceSyncSource, sanitizePriceSyncSource } from '@/lib/price-sync';

export const dynamic = 'force-dynamic';

const PERMISSION_FOR: Record<string, PermissionKey> = {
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

function guard(user: AuthUser, segment: string) {
  const perm = PERMISSION_FOR[segment];
  if (!perm || !can(user, perm)) return fail('You do not have permission for this action.', 403);
  // Administrator account management is reserved for Super Admins only.
  // An ordinary Admin can never invite, change or promote to SUPER_ADMIN.
  if (segment === 'admins' && user.role.key !== 'SUPER_ADMIN') {
    return fail('Only a Super Admin can manage administrator accounts.', 403);
  }
  return null;
}

export async function GET(_request: NextRequest, context: { params: Promise<{ path: string[] }> }) {
  const user = await getCurrentUser();
  if (!user) return fail('Sign in first.', 401);
  const { path } = await context.params;
  const denied = guard(user, path[0]);
  if (denied) return denied;

  switch (path[0]) {
    case 'pricing':
      return ok(await getPricingTierConfig());
    case 'homepage':
      return ok(await getHomepageContent());
    case 'admins': {
      const [staff, invites, roles, loginEvents] = await Promise.all([
        prisma.user.findMany({ where: { role: { isStaff: true } }, orderBy: { createdAt: 'asc' }, select: { id: true, name: true, email: true, status: true, twoFactorEnabled: true, lastLoginAt: true, createdAt: true, role: { select: { id: true, key: true, name: true } }, _count: { select: { sessions: true } } } }),
        prisma.adminInvite.findMany({ orderBy: { createdAt: 'desc' }, take: 50, include: { role: { select: { key: true, name: true } }, invitedBy: { select: { name: true, email: true } } } }),
        prisma.role.findMany({ where: { isStaff: true }, orderBy: { name: 'asc' }, select: { id: true, key: true, name: true, description: true } }),
        prisma.loginEvent.findMany({ where: { actor: 'ADMIN' }, orderBy: { createdAt: 'desc' }, take: 60, select: { id: true, email: true, success: true, reason: true, ip: true, createdAt: true, user: { select: { name: true } } } }),
      ]);
      return ok({ staff, invites, roles, loginEvents });
    }
    case 'refunds': {
      const url = new URL(_request.url);
      const status = url.searchParams.get('status');
      const rows = await prisma.refundRequest.findMany({
        where: status ? { status: status as never } : {},
        orderBy: { createdAt: 'desc' },
        take: 150,
        include: { user: { select: { id: true, name: true, email: true } }, order: { select: { id: true, orderNumber: true, status: true, baseTotalUsd: true, currency: true } }, processedBy: { select: { name: true, email: true } } },
      });
      return ok(rows.map((row) => ({ ...row, amountMinor: row.amountMinor.toString(), amountUsd: Number(row.amountUsd) })));
    }
    case 'products':
      return ok(await prisma.product.findMany({
        orderBy: { sortOrder: 'asc' },
        omit: { imageData: true },
        include: {
          configurations: { orderBy: { sortOrder: 'asc' } },
          addons: { orderBy: { sortOrder: 'asc' } },
          supplier: { select: { id: true, name: true, slug: true, driver: true, isActive: true, autoProvision: true } },
          pterodactylPanel: { select: { id: true, name: true, baseUrl: true, isActive: true } },
        },
      }));
    case 'suppliers':
      return ok(await prisma.supplier.findMany({
        orderBy: { createdAt: 'asc' },
        select: { id: true, name: true, slug: true, driver: true, baseUrl: true, notes: true, isActive: true, autoProvision: true, lastTestedAt: true, lastStatus: true, lastError: true, priority: true, fallbackSupplierId: true, responseTimeMs: true, successCount: true, errorCount: true, createdAt: true, updatedAt: true, _count: { select: { products: true, services: true } } },
      }));
    case 'pterodactyl': {
      const panels = await prisma.pterodactylPanel.findMany({
        orderBy: { createdAt: 'asc' },
        select: { id: true, name: true, baseUrl: true, clientKeyNote: true, isActive: true, lastTestedAt: true, lastStatus: true, lastError: true, syncedAt: true, createdAt: true, updatedAt: true, clientKeyEncrypted: true, locationsJson: true, nestsJson: true, _count: { select: { products: true, services: true } } },
      });
      return ok(panels.map(({ clientKeyEncrypted, ...panel }) => ({ ...panel, clientKeyConfigured: Boolean(clientKeyEncrypted) })));
    }
    case 'gateways': {
      const [fam, now] = await Promise.all([getFamGatewayConfig(), getNowPaymentsConfig()]);
      return ok({ famgateway: { enabled: fam.enabled, configured: fam.configured }, nowpayments: { enabled: now.enabled, configured: now.configured, ipnConfigured: Boolean(now.ipnSecret) } });
    }
    case 'payment-maintenance': {
      const [maintenance, fam, now] = await Promise.all([getPaymentMaintenance(), getFamGatewayConfig(), getNowPaymentsConfig()]);
      return ok({
        maintenance,
        providers: {
          famgateway: { enabled: fam.enabled, configured: fam.configured },
          nowpayments: { enabled: now.enabled, configured: now.configured, ipnConfigured: Boolean(now.ipnSecret) },
        },
      });
    }
    case 'price-sync':
      return ok(await getPriceHealth());
    case 'currency': {
      const [rates, settings] = await Promise.all([prisma.currencyRate.findMany(), getCurrencySettings()]);
      return ok({ rates, settings, effective: await getEffectiveRates() });
    }
    case 'coupons':
      return ok(await prisma.coupon.findMany({ orderBy: { createdAt: 'desc' } }));
    case 'affiliates':
      return ok(await prisma.affiliate.findMany({ orderBy: { createdAt: 'desc' }, include: { user: { select: { name: true, email: true } }, _count: { select: { referrals: true, commissions: true } } } }));
    case 'resellers':
      return ok(await prisma.reseller.findMany({ orderBy: { createdAt: 'desc' }, include: { user: { select: { name: true, email: true } }, _count: { select: { orders: true, services: true, apiKeys: true } } } }));
    case 'customers': {
      const url = new URL(_request.url);
      const q = (url.searchParams.get('q') ?? '').trim();
      const page = Math.max(1, Number(url.searchParams.get('page') ?? 1) || 1);
      const limit = Math.min(100, Math.max(1, Number(url.searchParams.get('limit') ?? 50) || 50));
      const favoriteOnly = url.searchParams.get('favorites') === '1';
      const favoriteRows = favoriteOnly ? await prisma.adminFavorite.findMany({ where: { adminId: user.id }, select: { customerId: true } }) : [];
      const where = {
        ...(q ? { OR: [{ email: { contains: q, mode: 'insensitive' as const } }, { name: { contains: q, mode: 'insensitive' as const } }] } : {}),
        ...(favoriteOnly ? { id: { in: favoriteRows.map((row) => row.customerId) } } : {}),
      };
      const [users, total] = await Promise.all([
        prisma.user.findMany({ where, orderBy: { createdAt: 'desc' }, skip: (page - 1) * limit, take: limit, select: { id: true, name: true, email: true, phone: true, country: true, currency: true, status: true, emailVerifiedAt: true, twoFactorEnabled: true, lastLoginAt: true, createdAt: true, role: { select: { key: true, name: true } }, wallet: { select: { balanceMinor: true, balanceUsd: true } }, _count: { select: { orders: true, services: true } } } }),
        prisma.user.count({ where }),
      ]);
      return ok({
        customers: users.map((user) => ({
          ...user,
          wallet: user.wallet ? { balanceMinor: user.wallet.balanceMinor.toString(), balanceUsd: Number(user.wallet.balanceUsd) } : null,
        })),
        page,
        limit,
        total,
      });
    }
    case 'orders': {
      const url = new URL(_request.url);
      const status = url.searchParams.get('status');
      const resellerId = url.searchParams.get('resellerId');
      const take = Math.min(100, Math.max(1, Number(url.searchParams.get('limit') ?? 50) || 50));
      return ok(await prisma.order.findMany({
        where: { ...(status ? { status: status as never } : {}), ...(resellerId ? { resellerId } : {}) },
        orderBy: { createdAt: 'desc' }, take,
        include: { user: { select: { id: true, name: true, email: true } }, items: true, services: { select: { id: true, name: true, status: true } }, payments: { select: { id: true, gateway: true, status: true, amount: true, currency: true } } },
      }));
    }
    case 'services':
      return ok(await prisma.hostingService.findMany({ orderBy: { createdAt: 'desc' }, take: 200, include: { user: { select: { id: true, name: true, email: true } }, pterodactylMapping: { select: { panelId: true, pterodactylServerId: true, serverIdentifier: true } } } }));
    case 'invoices':
      return ok(await prisma.invoice.findMany({ orderBy: { createdAt: 'desc' }, take: 200, include: { user: { select: { id: true, name: true, email: true } }, order: { select: { id: true, orderNumber: true } } } }));
    case 'transactions':
    case 'payments': {
      const url = new URL(_request.url);
      const status = url.searchParams.get('status');
      const gateway = url.searchParams.get('gateway');
      const take = Math.min(100, Math.max(1, Number(url.searchParams.get('limit') ?? 50) || 50));
      return ok(await prisma.payment.findMany({
        where: { ...(status ? { status: status as never } : {}), ...(gateway ? { gateway } : {}) },
        orderBy: { createdAt: 'desc' }, take,
        include: { user: { select: { id: true, name: true, email: true } }, order: { select: { id: true, orderNumber: true, status: true } }, cryptoTransaction: true, gatewayTransactions: { orderBy: { createdAt: 'desc' }, take: 5 } },
      }));
    }
    case 'wallets': {
      if (path[1]) {
        const userId = path[1];
        const [wallet, transactions, ledger] = await Promise.all([
          prisma.wallet.findUnique({ where: { userId }, include: { user: { select: { id: true, name: true, email: true } } } }),
          prisma.walletTransaction.findMany({ where: { userId }, orderBy: { createdAt: 'desc' }, take: 100 }),
          prisma.ledgerEntry.findMany({ where: { wallet: { userId } }, orderBy: { createdAt: 'desc' }, take: 200, include: { transaction: { select: { reference: true, type: true, description: true } } } }),
        ]);
        if (!wallet) return fail('Wallet not found.', 404);
        return ok({
          wallet: { userId, balanceMinor: wallet.balanceMinor.toString(), balanceUsd: Number(wallet.balanceUsd), user: wallet.user },
          transactions: transactions.map((tx) => ({ ...tx, amountMinor: tx.amountMinor.toString(), balanceAfterMinor: tx.balanceAfterMinor.toString() })),
          ledger: ledger.map((entry) => ({ ...entry, amountMinor: entry.amountMinor.toString() })),
        });
      }
      const wallets = await prisma.wallet.findMany({ orderBy: { updatedAt: 'desc' }, take: 200, include: { user: { select: { id: true, name: true, email: true, role: { select: { key: true } } } } } });
      return ok(wallets.map((wallet) => ({ userId: wallet.userId, balanceMinor: wallet.balanceMinor.toString(), balanceUsd: Number(wallet.balanceUsd), updatedAt: wallet.updatedAt, user: wallet.user })));
    }
    case 'withdrawals': {
      const status = new URL(_request.url).searchParams.get('status');
      const rows = await prisma.walletWithdrawal.findMany({ where: status ? { status: status as never } : {}, orderBy: { createdAt: 'desc' }, take: 200, include: { user: { select: { id: true, name: true, email: true } } } });
      return ok(rows.map((row) => ({ ...serializeWithdrawal(row), user: row.user })));
    }
    case 'webhooks':
      return ok(await prisma.webhook.findMany({ orderBy: { createdAt: 'desc' }, take: 100 }));
    case 'audit-logs':
      return ok(await prisma.auditLog.findMany({ orderBy: { createdAt: 'desc' }, take: 150, include: { user: { select: { id: true, name: true, email: true } } } }));
    case 'api-logs':
      return ok(await prisma.apiLog.findMany({ orderBy: { createdAt: 'desc' }, take: 150 }));
    case 'jobs': {
      const status = new URL(_request.url).searchParams.get('status');
      return ok(await prisma.backgroundJob.findMany({ where: status ? { status: status as never } : {}, orderBy: { createdAt: 'desc' }, take: 100 }));
    }
    case 'reseller-keys':
      return ok(await prisma.resellerApiKey.findMany({ orderBy: { createdAt: 'desc' }, select: { id: true, resellerId: true, label: true, keyPrefix: true, isActive: true, scopes: true, requestCount: true, lastUsedAt: true, createdAt: true, revokedAt: true, reseller: { select: { id: true, companyName: true, user: { select: { email: true } } } } } }));
    case 'reports': {
      const now = new Date();
      const since = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth() - 11, 1));
      const [successPayments, ordersByStatus, servicesByStatus, resellers, walletTotals, affiliateTotals, topProducts] = await Promise.all([
        prisma.payment.findMany({ where: { status: 'SUCCESS', verifiedAt: { gte: since } }, select: { gateway: true, settlementCurrency: true, settlementAmount: true, baseCurrencyAmount: true, verifiedAt: true } }),
        prisma.order.groupBy({ by: ['status'], _count: { _all: true }, where: { createdAt: { gte: since } } }),
        prisma.hostingService.groupBy({ by: ['status'], _count: { _all: true } }),
        prisma.reseller.count({ where: { status: 'ACTIVE' } }),
        prisma.wallet.aggregate({ _sum: { balanceMinor: true } }),
        prisma.commission.aggregate({ _sum: { amountUsd: true } }),
        prisma.orderItem.groupBy({ by: ['productSlug', 'productName'], _count: { _all: true }, _sum: { basePriceUsd: true }, orderBy: { _sum: { basePriceUsd: 'desc' } }, take: 10 }),
      ]);
      const byGateway: Record<string, { count: number; usd: number }> = {};
      const byCurrency: Record<string, { count: number; amount: number }> = {};
      const monthly: Record<string, { month: string; usd: number; count: number }> = {};
      for (const payment of successPayments) {
        const usd = Number(payment.baseCurrencyAmount);
        byGateway[payment.gateway] = byGateway[payment.gateway] ?? { count: 0, usd: 0 };
        byGateway[payment.gateway].count += 1;
        byGateway[payment.gateway].usd = Math.round((byGateway[payment.gateway].usd + usd) * 100) / 100;
        byCurrency[payment.settlementCurrency] = byCurrency[payment.settlementCurrency] ?? { count: 0, amount: 0 };
        byCurrency[payment.settlementCurrency].count += 1;
        byCurrency[payment.settlementCurrency].amount = Math.round((byCurrency[payment.settlementCurrency].amount + Number(payment.settlementAmount)) * 100) / 100;
        const month = (payment.verifiedAt ?? now).toISOString().slice(0, 7);
        monthly[month] = monthly[month] ?? { month, usd: 0, count: 0 };
        monthly[month].usd = Math.round((monthly[month].usd + usd) * 100) / 100;
        monthly[month].count += 1;
      }
      const grossUsd = Math.round(successPayments.reduce((sum, payment) => sum + Number(payment.baseCurrencyAmount), 0) * 100) / 100;
      return ok({
        generatedAt: now.toISOString(),
        currency: 'USD',
        revenue: { grossUsd, payments: successPayments.length, byGateway, byCurrency, monthly: Object.values(monthly).sort((a, b) => a.month.localeCompare(b.month)), providerFees: 'not tracked' },
        orders: ordersByStatus.map((row) => ({ status: row.status, count: row._count._all })),
        services: servicesByStatus.map((row) => ({ status: row.status, count: row._count._all })),
        activeResellers: resellers,
        walletLiabilityMinor: (walletTotals._sum.balanceMinor ?? 0n).toString(),
        walletLiabilityUsd: Number(walletTotals._sum.balanceMinor ?? 0n) / 100,
        affiliateCommissionsUsd: Number(affiliateTotals._sum.amountUsd ?? 0),
        topProducts: topProducts.map((row) => ({ slug: row.productSlug, name: row.productName, orders: row._count._all, baseUsd: Number(row._sum.basePriceUsd ?? 0) })),
      });
    }
    default:
      return fail('Unknown admin resource.', 404);
  }
}

export async function POST(request: NextRequest, context: { params: Promise<{ path: string[] }> }) {
  const user = await getCurrentUser();
  if (!user) return fail('Sign in first.', 401);
  if (!verifyCsrf(request)) return fail('Cross-site request blocked.', 403);
  const limited = await rateLimit(`admin-api:${user.id}`, 120, 60 * 1000);
  if (!limited.allowed) return tooMany(limited.retryAfter);
  const { path } = await context.params;
  const denied = guard(user, path[0]);
  if (denied) return denied;
  const body = await request.json().catch(() => ({}));
  const ip = getClientIp(request);
  const [seg, id, action] = path;

  try {
    /* ----------------------- Payment maintenance (server) -------------------- */
    if (seg === 'payment-maintenance' && id && (id === 'famgateway' || id === 'nowpayments')) {
      const parsed = z.object({ disabled: z.boolean(), reason: z.string().trim().min(3).max(300), confirm: z.literal(true) }).safeParse(body);
      if (!parsed.success) return fail('Enter a reason between 3 and 300 characters and confirm the change.', 422);
      const gateway = id as MaintenanceGateway;
      const result = await setGatewayMaintenance({
        gateway,
        disabled: parsed.data.disabled,
        reason: parsed.data.reason,
        actor: { id: user.id, name: user.name, email: user.email },
      });
      await audit({ userId: user.id, action: 'payments.maintenance_changed', entity: 'Settings', entityId: gateway, metadata: { gateway, oldValue: result.before, newValue: result.after, reason: parsed.data.reason }, ip });
      return ok(result);
    }

    /* ------------------------------ Price sync ------------------------------ */
    if (seg === 'price-sync' && id === 'run') {
      const result = await runPriceSync();
      await audit({ userId: user.id, action: 'price_sync.run', entity: 'Product', metadata: { status: result.status, changed: result.changed, queued: result.queued, errors: result.errors }, ip });
      return ok(result);
    }
    if (seg === 'price-sync' && id && action === 'approve') {
      const result = await approveQueuedPrice(id, user.id);
      await audit({ userId: user.id, action: 'price_sync.queue_approved', entity: 'Product', entityId: result.productId, metadata: { queueId: id, priceUsd: result.priceUsd }, ip });
      return ok(result);
    }
    if (seg === 'price-sync' && id && action === 'reject') {
      await rejectQueuedPrice(id, user.id);
      await audit({ userId: user.id, action: 'price_sync.queue_rejected', entity: 'Product', metadata: { queueId: id }, ip });
      return ok({ rejected: true });
    }
    if (seg === 'price-sync' && id === 'source') {
      const parsed = z.object({ url: z.string().trim().max(500).nullable(), apiKey: z.string().trim().max(500).optional().nullable(), confirm: z.literal(true) }).safeParse(body);
      if (!parsed.success) return fail('Check the price source fields and confirm the change.', 422);
      const nextSource = parsed.data.url ? sanitizePriceSyncSource({ url: parsed.data.url, apiKey: parsed.data.apiKey ?? null }) : null;
      if (parsed.data.url && !nextSource) return fail('Enter a valid HTTPS price source URL.', 422);
      await setPriceSyncSource(nextSource);
      await audit({ userId: user.id, action: 'price_sync.source_updated', entity: 'Settings', metadata: { configured: Boolean(nextSource) }, ip });
      return ok({ source: nextSource ? { url: nextSource.url, apiKeyConfigured: Boolean(nextSource.apiKey) } : null });
    }

    /* ---------------------------- Customer controls -------------------------- */
    if (seg === 'customers' && id && (action === 'ban' || action === 'unban')) {
      const parsed = z.object({ reason: z.string().trim().min(3).max(300), confirm: z.literal(true) }).safeParse(body);
      if (!parsed.success) return fail('Enter a reason between 3 and 300 characters and confirm the change.', 422);
      if (id === user.id) return fail('You cannot change the status of your own account.', 409);
      const target = await prisma.user.findUnique({ where: { id }, include: { role: true } });
      if (!target) return fail('Customer not found.', 404);
      if (target.role.key === 'SUPER_ADMIN') return fail('Super Admin accounts cannot be banned or suspended.', 409);
      if (target.role.isStaff && user.role.key !== 'SUPER_ADMIN') return fail('Only a Super Admin can change a staff account status.', 403);
      if (action === 'ban') {
        if (target.status === 'BANNED') return fail('This account is already banned.', 409);
        await prisma.$transaction([
          prisma.user.update({ where: { id }, data: { status: 'BANNED' } }),
          prisma.session.deleteMany({ where: { userId: id } }),
        ]);
        await audit({ userId: user.id, action: 'customer.banned', entity: 'User', entityId: id, metadata: { reason: parsed.data.reason, oldStatus: target.status, newStatus: 'BANNED', sessionsRevoked: true }, ip });
        return ok({ status: 'BANNED' });
      }
      if (target.status !== 'BANNED') return fail('Only a banned account can be unbanned. Use reactivate for suspended accounts.', 409);
      await prisma.user.update({ where: { id }, data: { status: 'ACTIVE' } });
      await audit({ userId: user.id, action: 'customer.unbanned', entity: 'User', entityId: id, metadata: { reason: parsed.data.reason, oldStatus: 'BANNED', newStatus: 'ACTIVE' }, ip });
      return ok({ status: 'ACTIVE' });
    }
    if (seg === 'customers' && id && action === 'favorite') {
      const existing = await prisma.adminFavorite.findUnique({ where: { adminId_customerId: { adminId: user.id, customerId: id } } });
      const customer = await prisma.user.findUnique({ where: { id }, select: { id: true } });
      if (!customer) return fail('Customer not found.', 404);
      if (existing) {
        await prisma.adminFavorite.delete({ where: { id: existing.id } });
        await audit({ userId: user.id, action: 'customer.favorite_removed', entity: 'User', entityId: id, ip });
        return ok({ favorite: false });
      }
      await prisma.adminFavorite.create({ data: { adminId: user.id, customerId: id } });
      await audit({ userId: user.id, action: 'customer.favorite_added', entity: 'User', entityId: id, ip });
      return ok({ favorite: true });
    }

    /* --------------------------- Soulixer services -------------------------- */
    if (seg === 'soulixer') {
      const section = path[1];
      const actionId = path[2];
      const verb = path[3];

      // Customer balance: always through the wallet ledger, with a reason and idempotency key.
      if (section === 'balance' && path.length === 2) {
        const parsed = balanceAdjustSchema.safeParse(body);
        if (!parsed.success) return fail(parsed.error.issues[0]?.message ?? 'Check the balance values.', 422);
        const target = await prisma.user.findUnique({ where: { id: parsed.data.userId }, select: { id: true, name: true, email: true } });
        if (!target) return fail('Customer not found.', 404);
        let result;
        try {
          result = await adjustCustomerBalance({ adminId: user.id, userId: target.id, amountUsd: parsed.data.amountUsd, reason: parsed.data.reason, idempotencyKey: parsed.data.idempotencyKey });
        } catch (error) {
          if (error instanceof WalletError) return fail(error.message, error.status === 402 ? 409 : error.status);
          throw error;
        }
        const amount = Math.round(parsed.data.amountUsd * 100) / 100;
        if (!result.duplicate) {
          await notify(target.id, {
            title: 'Wallet adjusted',
            body: `An administrator ${amount > 0 ? 'credited' : 'debited'} $${Math.abs(amount).toFixed(2)}: ${parsed.data.reason}`,
            type: amount > 0 ? 'SUCCESS' : 'WARNING',
            link: '/dashboard/wallet',
          });
        }
        await audit({
          userId: user.id,
          action: 'soulixer.balance_adjusted',
          entity: 'Wallet',
          entityId: target.id,
          metadata: { result: result.duplicate ? 'duplicate' : 'success', amountUsd: amount, reason: parsed.data.reason, idempotencyKey: parsed.data.idempotencyKey, txRef: result.txRef },
          ip,
        });
        return ok({ ...result, userId: target.id });
      }

      if (section === 'customers' && actionId && (verb === 'suspend' || verb === 'unsuspend') && path.length === 4) {
        const parsed = customerStatusSchema.safeParse({ userId: actionId, action: verb, reason: body?.reason ?? null });
        if (!parsed.success) return fail(parsed.error.issues[0]?.message ?? 'Check the status change.', 422);
        try {
          const result = await setCustomerStatus({ adminId: user.id, adminRoleKey: user.role.key, targetUserId: parsed.data.userId, action: parsed.data.action, reason: parsed.data.reason ?? null, ip });
          return ok(result);
        } catch (error) {
          if (error instanceof WalletError) return fail(error.message, error.status);
          throw error;
        }
      }

      if (section === 'assignments' && actionId === 'create' && path.length === 3) {
        const parsed = assignServiceSchema.safeParse(body);
        if (!parsed.success) return fail(parsed.error.issues[0]?.message ?? 'Check the assignment form.', 422);
        const customer = parsed.data.userId
          ? await prisma.user.findUnique({ where: { id: parsed.data.userId }, select: { id: true, email: true, status: true } })
          : await prisma.user.findUnique({ where: { email: (parsed.data.customerEmail ?? '').toLowerCase() }, select: { id: true, email: true, status: true } });
        if (!customer) return fail('Customer not found. Use the email address of an existing Swappy account.', 404);
        const existing = await prisma.soulixerAssignment.findUnique({ where: { serviceId: parsed.data.serviceId } });
        if (existing && existing.status !== 'REVOKED') return fail('This Soulixer service is already assigned to a customer. Remove that assignment first.', 409);
        let details;
        try {
          details = await soulixerApi.getService(parsed.data.serviceId);
        } catch (error) {
          const message = error instanceof SoulixerError ? error.message : 'Could not verify the service with Soulixer.';
          return fail(message, error instanceof SoulixerError ? error.status : 502);
        }
        const remote = details.data;
        const rawName = (remote?.name ?? parsed.data.displayName ?? `Game service ${parsed.data.serviceId}`).trim();
        // Customers see this name. Never store supplier branding in it.
        const name = containsSupplierTerm(rawName) ? `Game service ${parsed.data.serviceId}` : rawName;
        const saved = existing
          ? await prisma.soulixerAssignment.update({
              where: { serviceId: parsed.data.serviceId },
              data: { userId: customer.id, name, uuid: remote?.uuid ?? null, panelId: null, status: 'ACTIVE', pausedAt: null, revokedAt: null, assignedById: user.id },
            })
          : await prisma.soulixerAssignment.create({
              data: { serviceId: parsed.data.serviceId, userId: customer.id, name, uuid: remote?.uuid ?? null, status: 'ACTIVE', assignedById: user.id },
            });
        await audit({ userId: user.id, action: 'soulixer.assignment_created', entity: 'SoulixerAssignment', entityId: saved.id, metadata: { result: 'success', serviceId: saved.serviceId, customerId: customer.id }, ip });
        return ok(saved);
      }

      if (section === 'assignments' && actionId && (verb === 'pause' || verb === 'resume' || verb === 'remove') && path.length === 4) {
        const parsed = assignmentActionSchema.safeParse({ action: verb, reason: body?.reason ?? null });
        if (!parsed.success) return fail(parsed.error.issues[0]?.message ?? 'Check the assignment action.', 422);
        const assignment = await prisma.soulixerAssignment.findUnique({ where: { id: actionId } });
        if (!assignment) return fail('Assignment not found.', 404);
        const data = parsed.data.action === 'pause'
          ? { status: 'PAUSED', pausedAt: new Date() }
          : parsed.data.action === 'resume'
            ? { status: 'ACTIVE', pausedAt: null }
            : { status: 'REVOKED', revokedAt: new Date() };
        const updated = await prisma.soulixerAssignment.update({ where: { id: assignment.id }, data });
        await audit({
          userId: user.id,
          action: `soulixer.assignment_${parsed.data.action}`,
          entity: 'SoulixerAssignment',
          entityId: assignment.id,
          metadata: { result: 'success', serviceId: assignment.serviceId, customerId: assignment.userId, reason: parsed.data.reason ?? null },
          ip,
        });
        return ok({ id: updated.id, status: updated.status });
      }

      if (section === 'order-requests' && actionId && (verb === 'accept' || verb === 'deny') && path.length === 4) {
        const parsed = decisionSchema.safeParse(body ?? {});
        if (!parsed.success) return fail(parsed.error.issues[0]?.message ?? 'Check the decision note.', 422);
        try {
          const result = await decideServiceRequest({ adminId: user.id, requestId: actionId, decision: verb, note: parsed.data.note ?? null, ip });
          if (!result.duplicate) {
            await notify(result.request.userId, {
              title: verb === 'accept' ? 'Service request accepted' : 'Service request denied',
              body: verb === 'accept'
                ? `Your request for "${result.request.serviceName}" was accepted. Our team will contact you with the next steps.`
                : `Your request for "${result.request.serviceName}" was denied.${parsed.data.note ? ` Note: ${parsed.data.note}` : ''}`,
              type: verb === 'accept' ? 'SUCCESS' : 'WARNING',
              link: '/dashboard/services',
            });
          }
          return ok({ id: result.request.id, status: result.request.status, duplicate: result.duplicate });
        } catch (error) {
          if (error instanceof WalletError) return fail(error.message, error.status);
          throw error;
        }
      }

      return fail('Unknown Soulixer admin action.', 404);
    }
    /* ------------------------------ Admin team ------------------------------ */
    if (seg === 'admins' && id === 'invite') {
      const parsed = z.object({ email: z.string().trim().email().max(200), name: z.string().trim().min(2).max(100), roleKey: z.enum(['SUPER_ADMIN', 'ADMIN', 'SUPPORT', 'BILLING']) }).safeParse(body);
      if (!parsed.success) return fail(parsed.error.issues[0]?.message ?? 'Check the invitation form.', 422);
      try {
        const result = await createAdminInvite({ ...parsed.data, invitedById: user.id, inviterName: user.name, appUrl: (process.env.APP_URL || request.nextUrl.origin).replace(/\/+$/, ''), ip });
        return ok(result);
      } catch (error) {
        if (error instanceof AdminTeamError) return fail(error.message, error.status);
        throw error;
      }
    }
    /* -------------------------------- Refunds ------------------------------ */
    if (seg === 'refunds' && id && (action === 'approve' || action === 'reject')) {
      const parsed = z.object({
        amountUsd: z.number().positive().max(1_000_000).optional().nullable(),
        method: z.enum(['WALLET', 'ORIGINAL']).optional().nullable(),
        adminNote: z.string().trim().max(500).optional().nullable(),
      }).safeParse(body ?? {});
      if (!parsed.success) return fail(parsed.error.issues[0]?.message ?? 'Check the refund values.', 422);
      let result;
      try {
        result = await processRefundRequest({ refundId: id, action, adminId: user.id, adminEmail: user.email, amountUsd: parsed.data.amountUsd ?? null, method: parsed.data.method ?? null, adminNote: parsed.data.adminNote ?? null });
      } catch (error) {
        if (error instanceof RefundError) return fail(error.message, error.status);
        throw error;
      }
      if (action === 'approve') {
        await notify(result.userId, { title: 'Refund approved', body: `Refund ${result.refundNumber} for order ${result.orderNumber} was approved. $${result.approvedUsd.toFixed(2)} USD was credited to your wallet.`, type: 'SUCCESS', link: '/dashboard/wallet' });
        if (result.userEmail) {
          await enqueueEmail({ to: result.userEmail, content: refundEmail({ name: result.userName, orderNumber: result.orderNumber, amount: `$${result.approvedUsd.toFixed(2)} USD` }), idempotencyKey: `refund-request:${id}` });
        }
      } else {
        await notify(result.userId, { title: 'Refund request rejected', body: `Your refund request ${result.refundNumber} for order ${result.orderNumber} was not approved. ${parsed.data.adminNote ?? ''}`.trim(), type: 'WARNING', link: '/dashboard/invoices' });
        if (result.userEmail) {
          await enqueueEmail({ to: result.userEmail, content: refundRejectedEmail({ name: result.userName, orderNumber: result.orderNumber, reason: parsed.data.adminNote }), idempotencyKey: `refund-rejected:${id}` });
        }
      }
      await audit({ userId: user.id, action: `refund.${action}`, entity: 'RefundRequest', entityId: id, metadata: { approvedUsd: result.approvedUsd, orderNumber: result.orderNumber, full: result.full }, ip });
      return ok(result);
    }
    /* ------------------------------- Products ------------------------------ */
    if (seg === 'products' && path.length === 1) {
      const parsed = productSchema.safeParse(body);
      if (!parsed.success) return fail(parsed.error.issues[0]?.message ?? 'Check the product form.', 422);
      const product = await prisma.product.create({ data: buildProductData(parsed.data) as never });
      await invalidateCatalogCache();
      await audit({ userId: user.id, action: 'product.created', entity: 'Product', entityId: product.id, ip });
      return ok(product);
    }
    if (seg === 'products' && id && action === 'configurations') {
      const parsed = z.object({ name: z.string().trim().min(1).max(80), cpuCores: z.number().min(0).max(512), memoryMb: z.number().int().min(128).max(4_000_000), diskMb: z.number().int().min(128).max(100_000_000), bandwidthTb: z.number().int().min(1).max(100_000), priceDeltaUsd: z.number().min(-100000).max(100000), isDefault: z.boolean().optional() }).safeParse(body);
      if (!parsed.success) return fail(parsed.error.issues[0]?.message ?? 'Check the configuration values.', 422);
      const config = await prisma.$transaction(async (tx) => {
        if (parsed.data.isDefault) await tx.productConfiguration.updateMany({ where: { productId: id }, data: { isDefault: false } });
        return tx.productConfiguration.create({ data: { productId: id, ...parsed.data, isDefault: Boolean(parsed.data.isDefault) } });
      });
      await invalidateCatalogCache();
      await audit({ userId: user.id, action: 'product.configuration_added', entity: 'Product', entityId: id, ip });
      return ok(config);
    }
    if (seg === 'products' && id && action === 'addons') {
      const parsed = z.object({ name: z.string().trim().min(1).max(80), description: z.string().trim().max(300).optional().nullable(), priceUsd: z.number().min(0).max(100000), isActive: z.boolean().optional() }).safeParse(body);
      if (!parsed.success) return fail(parsed.error.issues[0]?.message ?? 'Check the add-on values.', 422);
      const addon = await prisma.productAddon.create({ data: { productId: id, name: parsed.data.name, description: parsed.data.description || null, priceUsd: parsed.data.priceUsd, isActive: parsed.data.isActive ?? true } });
      await invalidateCatalogCache();
      await audit({ userId: user.id, action: 'product.addon_added', entity: 'Product', entityId: id, ip });
      return ok(addon);
    }
    /* ------------------------------- Suppliers ----------------------------- */
    if (seg === 'suppliers' && path.length === 1) {
      const parsed = supplierSchema.safeParse(body);
      if (!parsed.success) return fail(parsed.error.issues[0]?.message ?? 'Check the supplier form.', 422);
      if (parsed.data.baseUrl) {
        try { assertSafeOutboundUrl(parsed.data.baseUrl, 'Supplier base URL'); } catch (error) { return fail(error instanceof Error ? error.message : 'Invalid supplier base URL.', 422); }
      }
      const supplier = await prisma.supplier.create({ data: buildSupplierData(parsed.data) as never });
      await audit({ userId: user.id, action: 'supplier.created', entity: 'Supplier', entityId: supplier.id, ip });
      return ok(supplier);
    }
    if (seg === 'suppliers' && id && action === 'test') {
      const supplier = await prisma.supplier.findUnique({ where: { id } });
      if (!supplier) return fail('Supplier not found.', 404);
      const message = supplier.driver === 'MANUAL' ? 'Manual fulfilment driver: no provider API is connected. Orders for this supplier stay pending until an administrator activates them.' : 'No verified API driver is configured for this supplier yet. Its orders stay pending until activated manually.';
      const updated = await prisma.supplier.update({ where: { id }, data: { lastTestedAt: new Date(), lastStatus: 'MANUAL', lastError: null } });
      await audit({ userId: user.id, action: 'supplier.tested', entity: 'Supplier', entityId: id, ip });
      return ok({ ok: true, message, supplier: updated });
    }
    /* ----------------------------- Pterodactyl ----------------------------- */
    if (seg === 'pterodactyl' && path.length === 1) {
      const parsed = panelSchema.safeParse(body);
      if (!parsed.success) return fail(parsed.error.issues[0]?.message ?? 'Check the panel form.', 422);
      if (!parsed.data.applicationKey) return fail('Application API key is required.', 422);
      let safePanelUrl: string;
      try {
        safePanelUrl = assertSafeOutboundUrl(parsed.data.baseUrl, 'Panel URL').toString().replace(/\/+$/, '');
      } catch (error) {
        return fail(error instanceof Error ? error.message : 'Invalid panel URL.', 422);
      }
      const exists = await prisma.pterodactylPanel.findUnique({ where: { baseUrl: safePanelUrl } });
      if (exists) return fail('A panel with this URL already exists.', 409);
      const panel = await prisma.pterodactylPanel.create({
        data: { name: parsed.data.name, baseUrl: safePanelUrl, applicationKeyEncrypted: encryptSecret(parsed.data.applicationKey as string), clientKeyEncrypted: parsed.data.clientKey ? encryptSecret(parsed.data.clientKey) : null, clientKeyNote: parsed.data.clientKeyNote || null, isActive: parsed.data.isActive ?? true },
      });
      await audit({ userId: user.id, action: 'pterodactyl.created', entity: 'PterodactylPanel', entityId: panel.id, ip });
      return ok({ id: panel.id });
    }
    if (seg === 'pterodactyl' && id && action === 'test') {
      const result = await testPanelConnection(id as string);
      await audit({ userId: user.id, action: 'pterodactyl.tested', entity: 'PterodactylPanel', entityId: id, metadata: { ok: result.ok }, ip });
      return ok(result);
    }
    if (seg === 'pterodactyl' && id && action === 'sync') {
      const result = await syncPanel(id);
      await audit({ userId: user.id, action: 'pterodactyl.synced', entity: 'PterodactylPanel', entityId: id, metadata: result, ip });
      return ok(result);
    }
    /* -------------------------------- Orders ------------------------------- */
    if (seg === 'orders' && id && action === 'retry') {
      const result = await provisionOrder(id);
      await audit({ userId: user.id, action: 'order.provision_retry', entity: 'Order', entityId: id, metadata: { ok: result.ok ?? false, skipped: result.skipped ?? false, manualPending: result.manualPending ?? false }, ip });
      return ok({ result, message: result.skipped ? 'Provisioning was skipped: the order is not in a retryable state or another worker holds its lock.' : result.manualPending ? 'Manual setup is still required. Activate each pending service below once the server is delivered.' : 'Provisioning completed. Services on this order are now active.' });
    }
    if (seg === 'orders' && id && action === 'description') {
      const parsed = z.object({ description: z.string().trim().max(500), confirm: z.literal(true) }).safeParse(body);
      if (!parsed.success) return fail('The description must be 500 characters or fewer, and the change must be confirmed.', 422);
      if (containsSupplierTerm(parsed.data.description)) return fail('This description contains a restricted term. Write a customer-safe description.', 422);
      const order = await prisma.order.findUnique({ where: { id }, select: { id: true, customerDescription: true, userId: true, orderNumber: true } });
      if (!order) return fail('Order not found.', 404);
      await prisma.order.update({ where: { id }, data: { customerDescription: parsed.data.description || null } });
      await audit({ userId: user.id, action: 'order.description_updated', entity: 'Order', entityId: id, metadata: { oldDescription: order.customerDescription, newDescription: parsed.data.description || null }, ip });
      await notify(order.userId, {
        title: `Order ${order.orderNumber} updated`,
        body: parsed.data.description || 'The progress note on your order was updated. Open your orders to view the latest status.',
        type: 'INFO',
        kind: 'ORDER_STATUS_CHANGED',
        dedupeKey: `order-description:${id}:${Date.now()}`,
        link: '/dashboard/orders',
      }).catch(() => null);
      return ok({ customerDescription: parsed.data.description || null });
    }
    if (seg === 'orders' && id && action === 'cancel') {
      const order = await prisma.order.findUnique({ where: { id } });
      if (!order) return fail('Order not found.', 404);
      if (order.status !== 'PENDING_PAYMENT' && order.status !== 'FAILED') return fail('Only unpaid orders can be cancelled.', 409);
      await prisma.$transaction([
        prisma.order.update({ where: { id }, data: { status: 'CANCELLED' } }),
        prisma.invoice.updateMany({ where: { orderId: id, status: { in: ['OPEN', 'OVERDUE'] } }, data: { status: 'VOID' } }),
        prisma.payment.updateMany({ where: { orderId: id, status: 'PENDING' }, data: { status: 'CANCELLED', failureReason: 'Order cancelled by administrator.' } }),
      ]);
      await audit({ userId: user.id, action: 'order.cancelled', entity: 'Order', entityId: id, ip });
      return ok({ cancelled: true });
    }
    if (seg === 'orders' && id && action === 'refund-wallet') {
      const result = await refundOrderToWallet(id, user.id, user.email);
      await audit({ userId: user.id, action: 'order.refunded_wallet', entity: 'Order', entityId: id, metadata: { amountUsd: result.amountUsd, orderNumber: result.orderNumber }, ip });
      return ok(result);
    }
    /* ------------------------------- Services ------------------------------ */
    if (seg === 'services' && id && (action === 'archive' || action === 'unarchive')) {
      const service = await prisma.hostingService.findUnique({ where: { id }, select: { id: true, status: true, archivedAt: true } });
      if (!service) return fail('Service not found.', 404);
      if (action === 'archive') {
        if (!['CANCELLED', 'TERMINATED'].includes(service.status)) return fail('Only cancelled or terminated services can be archived. End the service first so the customer keeps accurate history.', 409);
        await prisma.hostingService.update({ where: { id }, data: { archivedAt: service.archivedAt ?? new Date() } });
      } else {
        await prisma.hostingService.update({ where: { id }, data: { archivedAt: null } });
      }
      await audit({ userId: user.id, action: `service.${action}`, entity: 'HostingService', entityId: id, ip });
      return ok({ archived: action === 'archive' });
    }
    if (seg === 'services' && id && action === 'activate') {
      const parsed = z.object({ ipAddress: z.string().trim().min(3).max(100), hostname: z.string().trim().max(150).optional().nullable(), username: z.string().trim().max(100).optional().nullable(), password: z.string().max(300).optional().nullable(), note: z.string().trim().max(500).optional().nullable() }).safeParse(body);
      if (!parsed.success) return fail(parsed.error.issues[0]?.message ?? 'Enter the server IP address.', 422);
      const service = await activateManualService({ serviceId: id, adminId: user.id, ...parsed.data });
      await audit({ userId: user.id, action: 'service.manual_activated', entity: 'HostingService', entityId: id, ip });
      return ok({ status: service.status });
    }
    if (seg === 'services' && id && (action === 'suspend' || action === 'unsuspend' || action === 'terminate')) {
      const service = await prisma.hostingService.findUnique({ where: { id }, include: { pterodactylMapping: true } });
      if (!service) return fail('Service not found.', 404);
      if (action === 'suspend') {
        if (service.pterodactylMapping) await suspendHostingService(id);
        else await prisma.hostingService.update({ where: { id }, data: { status: 'SUSPENDED', suspendedAt: new Date() } });
      } else if (action === 'unsuspend') {
        if (service.pterodactylMapping) await unsuspendHostingService(id);
        else await prisma.hostingService.update({ where: { id }, data: { status: 'ACTIVE', suspendedAt: null } });
      } else {
        if (service.pterodactylMapping) await terminateHostingService(id);
        else await prisma.hostingService.update({ where: { id }, data: { status: 'TERMINATED', cancellationRequestedAt: service.cancellationRequestedAt ?? new Date() } });
      }
      await audit({ userId: user.id, action: `service.${action}`, entity: 'HostingService', entityId: id, ip });
      return ok({ done: true });
    }
    /* -------------------------------- Wallet ------------------------------- */
    if (seg === 'wallets' && id && action === 'adjust') {
      const parsed = z.object({ amountUsd: z.number().min(-100000).max(100000).refine((value) => value !== 0, 'Amount cannot be zero.'), description: z.string().trim().min(3).max(200) }).safeParse(body);
      if (!parsed.success) return fail(parsed.error.issues[0]?.message ?? 'Check the adjustment values.', 422);
      const target = await prisma.user.findUnique({ where: { id } });
      if (!target) return fail('Customer not found.', 404);
      const amount = Math.round(parsed.data.amountUsd * 100) / 100;
      let movement;
      try {
        movement = await adminAdjustWallet({ userId: id, amountUsd: amount, description: parsed.data.description, adminId: user.id });
      } catch (error) {
        if (error instanceof WalletError && error.status === 402) return fail('This adjustment would make the wallet balance negative.', 409);
        throw error;
      }
      if (movement.duplicate) return fail('Duplicate adjustment reference.', 409);
      const balanceUsd = Number(movement.balanceMinor) / 100;
      await notify(id, { title: 'Wallet adjusted', body: `An administrator ${amount > 0 ? 'credited' : 'debited'} $${Math.abs(amount).toFixed(2)}: ${parsed.data.description}`, type: amount > 0 ? 'SUCCESS' : 'WARNING', link: '/dashboard/wallet' });
      if (target.email) {
        await enqueueEmail({
          to: target.email,
          content: walletEmail({ name: target.name, direction: amount > 0 ? 'credit' : 'debit', amount: `$${Math.abs(amount).toFixed(2)} USD`, description: parsed.data.description, balance: `$${balanceUsd.toFixed(2)} USD` }),
          idempotencyKey: `wallet-adjust:${movement.transaction.id}`,
        });
      }
      await audit({ userId: user.id, action: 'wallet.adjusted', entity: 'Wallet', entityId: id, metadata: { amountUsd: amount, description: parsed.data.description, txRef: movement.transaction.txRef }, ip });
      return ok({ balanceUsd, balanceMinor: movement.balanceMinor.toString(), transactionId: movement.transaction.id });
    }
    /* ----------------------------- Withdrawals ----------------------------- */
    if (seg === 'withdrawals' && id && ['approve', 'reject', 'mark-paid'].includes(action ?? '')) {
      const parsed = z.object({ adminNote: z.string().trim().max(300).optional().nullable() }).safeParse(body ?? {});
      const result = await processWithdrawal({ withdrawalId: id, action: action as 'approve' | 'reject' | 'mark-paid', adminId: user.id, adminNote: parsed.success ? parsed.data.adminNote : null });
      const target = await prisma.walletWithdrawal.findUnique({ where: { id }, select: { userId: true, amountUsd: true, status: true, payoutMethod: true, user: { select: { name: true, email: true } } } });
      if (target) {
        await notify(target.userId, { title: `Withdrawal ${target.status.toLowerCase()}`, body: `Your withdrawal of $${Number(target.amountUsd).toFixed(2)} is now ${target.status.toLowerCase()}.`, type: target.status === 'REJECTED' ? 'WARNING' : 'SUCCESS', link: '/dashboard/wallet' });
        if (target.user?.email) {
          await enqueueEmail({
            to: target.user.email,
            content: withdrawalUpdateEmail({ name: target.user.name, amount: `$${Number(target.amountUsd).toFixed(2)} USD`, status: target.status, method: target.payoutMethod, adminNote: parsed.success ? parsed.data.adminNote : null }),
            idempotencyKey: `withdrawal:${id}:${target.status}`,
          });
        }
      }
      await audit({ userId: user.id, action: `withdrawal.${action}`, entity: 'WalletWithdrawal', entityId: id, metadata: { adminNote: parsed.success ? parsed.data.adminNote ?? null : null }, ip });
      return ok(result);
    }
    /* ------------------------------ Jobs / logs ----------------------------- */
    if (seg === 'jobs' && id && action === 'retry') {
      const job = await retryJob(id);
      const result = await runJobs({ limit: 1 }).catch(() => null);
      await audit({ userId: user.id, action: 'job.retried', entity: 'BackgroundJob', entityId: id, metadata: { type: job.type, result }, ip });
      return ok({ job, result });
    }
    if (seg === 'webhooks' && id && action === 'retry') {
      const webhook = await prisma.webhook.findUnique({ where: { id } });
      if (!webhook) return fail('Webhook not found.', 404);
      if (webhook.provider !== 'famgateway') return fail('Only FamGateway webhooks can be re-verified server-side. NOWPayments webhooks settle only when the provider re-sends a signed IPN.', 422);
      const result = await retryFailedWebhooks();
      await audit({ userId: user.id, action: 'webhook.retry', entity: 'Webhook', entityId: id, metadata: result, ip });
      return ok(result);
    }
    if (seg === 'payments' && id && action === 'reconcile') {
      const payment = await prisma.payment.findUnique({ where: { id } });
      if (!payment) return fail('Payment not found.', 404);
      if (payment.gateway !== 'famgateway') return fail('Only FamGateway pending payments can be reconciled server-side. Crypto payments settle on verified IPN only.', 422);
      const result = await reconcileFamPayments(payment.orderId);
      await audit({ userId: user.id, action: 'payment.reconciled', entity: 'Payment', entityId: id, metadata: result, ip });
      return ok(result);
    }
    if (seg === 'services' && id && action === 'reinstall') {
      const service = await prisma.hostingService.findUnique({ where: { id }, include: { pterodactylMapping: true } });
      if (!service) return fail('Service not found.', 404);
      if (!service.pterodactylMapping) return fail('Reinstall is only supported for Pterodactyl services.', 409);
      const { reinstallService } = await import('@/lib/provisioning/pterodactyl');
      await reinstallService(id, { via: 'admin' });
      await audit({ userId: user.id, action: 'service.reinstall_requested', entity: 'HostingService', entityId: id, ip });
      return ok({ requested: true });
    }
    if (seg === 'services' && id && action === 'sync') {
      const { syncServiceFromPanel } = await import('@/lib/provisioning/pterodactyl');
      const result = await syncServiceFromPanel(id);
      await audit({ userId: user.id, action: 'service.synced', entity: 'HostingService', entityId: id, metadata: result, ip });
      return ok(result);
    }
    if (seg === 'reseller-keys' && id && action === 'revoke') {
      const key = await prisma.resellerApiKey.findUnique({ where: { id } });
      if (!key) return fail('API key not found.', 404);
      await prisma.resellerApiKey.update({ where: { id }, data: { isActive: false, revokedAt: new Date() } });
      await audit({ userId: user.id, action: 'reseller.api_key_revoked_by_admin', entity: 'ResellerApiKey', entityId: id, ip });
      return ok({ revoked: true });
    }
    /* ------------------------------ Diagnostics ---------------------------- */
    if (seg === 'diagnostics' && id === 'test-email' && path.length === 2) {
      const emailLimit = await rateLimit(`admin-test-email:${user.id}`, 5, 15 * 60 * 1000);
      if (!emailLimit.allowed) return tooMany(emailLimit.retryAfter);
      const parsed = z.object({ to: z.string().trim().email().max(200) }).safeParse(body ?? {});
      if (!parsed.success) return fail('Enter a valid recipient email address.', 422);
      const outcome = await runTestEmail(parsed.data.to.toLowerCase(), user.name);
      await audit({
        userId: user.id,
        action: 'diagnostics.test_email',
        entity: 'Diagnostics',
        metadata: { delivered: outcome.result.delivered, failureType: outcome.result.failureType ?? null, httpStatus: outcome.result.httpStatus ?? null },
        ip,
      });
      return ok({ to: outcome.to, delivered: outcome.result.delivered, messageId: outcome.result.id ?? null, failureType: outcome.result.failureType ?? null, error: outcome.result.error ?? null, providerMessage: outcome.result.providerMessage ?? null, httpStatus: outcome.result.httpStatus ?? null });
    }
    if (seg === 'diagnostics' && id === 'run' && path.length === 2) {
      const diagLimit = await rateLimit(`admin-diagnostics:${user.id}`, 10, 60 * 1000);
      if (!diagLimit.allowed) return tooMany(diagLimit.retryAfter);
      const parsed = z
        .object({ targets: z.array(z.enum(DIAGNOSTIC_TARGETS)).min(1).optional() })
        .safeParse(body ?? {});
      if (!parsed.success) return fail(parsed.error.issues[0]?.message ?? 'Choose valid diagnostic targets.', 422);
      const report = await runDiagnostics({ targets: parsed.data.targets });
      await audit({
        userId: user.id,
        action: 'diagnostics.run',
        entity: 'Diagnostics',
        metadata: {
          readOnly: true,
          results: report.results.map((result) => ({
            target: result.target,
            ok: result.ok,
            configured: result.configured,
            checks: result.checks.map((entry) => ({
              name: entry.name,
              status: entry.status,
              httpStatus: entry.httpStatus,
              message: entry.message.slice(0, 300),
            })),
          })),
        },
        ip,
      });
      return ok(report);
    }
    if (seg === 'cron' && id && action === 'run') {
      const { ensurePeriodicJobs } = await import('@/lib/jobs');
      const created = await ensurePeriodicJobs();
      const result = await runJobs({ limit: 10 });
      await audit({ userId: user.id, action: 'cron.manual_run', metadata: { created, result }, ip });
      return ok({ created, result });
    }
    /* -------------------------------- Coupons ------------------------------ */
    if (seg === 'coupons' && path.length === 1) {
      const parsed = z.object({ code: z.string().trim().toUpperCase().regex(/^[A-Z0-9_-]{3,30}$/), description: z.string().trim().max(200).optional().nullable(), type: z.enum(['PERCENT', 'FIXED']), value: z.number().positive().max(100000), minOrderUsd: z.number().min(0).max(100000).optional(), maxUses: z.number().int().min(1).max(1_000_000).optional().nullable(), perUserLimit: z.number().int().min(1).max(100).optional(), expiresAt: z.string().optional().nullable(), isActive: z.boolean().optional() }).safeParse(body);
      if (!parsed.success) return fail(parsed.error.issues[0]?.message ?? 'Check the coupon form.', 422);
      if (parsed.data.type === 'PERCENT' && parsed.data.value > 100) return fail('Percentage discount cannot exceed 100%.', 422);
      const exists = await prisma.coupon.findUnique({ where: { code: parsed.data.code } });
      if (exists) return fail('A coupon with this code already exists.', 409);
      const coupon = await prisma.coupon.create({ data: { code: parsed.data.code, description: parsed.data.description || null, type: parsed.data.type, value: parsed.data.value, minOrderUsd: parsed.data.minOrderUsd ?? 0, maxUses: parsed.data.maxUses ?? null, perUserLimit: parsed.data.perUserLimit ?? 1, expiresAt: parsed.data.expiresAt ? new Date(parsed.data.expiresAt) : null, isActive: parsed.data.isActive ?? true, createdById: user.id } });
      await audit({ userId: user.id, action: 'coupon.created', entity: 'Coupon', entityId: coupon.id, metadata: { code: coupon.code }, ip });
      return ok(coupon);
    }
    /* ------------------------------- Gateways ------------------------------ */
    if (seg === 'gateways' && id === 'famgateway') {
      const parsed = z.object({ enabled: z.boolean().optional(), apiKey: z.string().trim().max(300).optional() }).safeParse(body);
      if (!parsed.success) return fail('Check the FamGateway settings.', 422);
      await setFamGatewayConfig({ enabled: parsed.data.enabled, ...(parsed.data.apiKey !== undefined ? { apiKey: parsed.data.apiKey || null } : {}) });
      await audit({ userId: user.id, action: 'gateway.famgateway_updated', entity: 'Settings', entityId: 'famgateway', ip });
      return ok({ saved: true });
    }
    if (seg === 'gateways' && id === 'nowpayments') {
      const parsed = z.object({ enabled: z.boolean().optional(), apiKey: z.string().trim().max(300).optional(), ipnSecret: z.string().trim().max(300).optional() }).safeParse(body);
      if (!parsed.success) return fail('Check the NOWPayments settings.', 422);
      await setNowPaymentsConfig({ enabled: parsed.data.enabled, ...(parsed.data.apiKey !== undefined ? { apiKey: parsed.data.apiKey || null } : {}), ...(parsed.data.ipnSecret !== undefined ? { ipnSecret: parsed.data.ipnSecret || null } : {}) });
      await audit({ userId: user.id, action: 'gateway.nowpayments_updated', entity: 'Settings', entityId: 'nowpayments', ip });
      return ok({ saved: true });
    }
    /* -------------------------------- Currency ----------------------------- */
    if (seg === 'currency' && id === 'sync') {
      const result = await syncRates(true);
      clearRatesCache();
      await audit({ userId: user.id, action: 'currency.synced', entity: 'CurrencyRate', metadata: result, ip });
      if (!result.synced && result.error) return fail(`Provider sync failed: ${result.error}. Existing rates were kept.`, 502);
      return ok(result);
    }
    /* -------------------------------- Tickets ------------------------------ */
    if (seg === 'tickets' && id && action === 'reply') {
      const parsed = z.object({ message: z.string().trim().min(2).max(5000), isInternal: z.boolean().optional(), attachment: z.unknown().optional() }).safeParse(body);
      if (!parsed.success) return fail('Write a reply before sending.', 422);
      const ticket = await prisma.supportTicket.findUnique({ where: { id }, include: { user: { select: { name: true, email: true } } } });
      if (!ticket) return fail('Ticket not found.', 404);
      if (ticket.status === 'CLOSED' && !parsed.data.isInternal) return fail('This ticket is closed.', 409);
      let attachment;
      try {
        attachment = parseTicketAttachment(parsed.data.attachment);
      } catch (error) {
        return fail(error instanceof Error ? error.message : 'Invalid attachment.', 422);
      }
      const internal = Boolean(parsed.data.isInternal);
      const [createdMessage] = await prisma.$transaction([
        prisma.ticketMessage.create({ data: { ticketId: id, userId: user.id, isStaff: true, isInternal: internal, body: parsed.data.message, ...(attachment ? { attachmentName: attachment.name, attachmentMime: attachment.mime, attachmentSize: attachment.size, attachmentData: new Uint8Array(attachment.data) } : {}) } }),
        prisma.supportTicket.update({ where: { id }, data: internal ? { assignedToId: ticket.assignedToId ?? user.id } : { status: 'ANSWERED', assignedToId: ticket.assignedToId ?? user.id } }),
      ]);
      if (!internal) {
        await notify(ticket.userId, { title: `Support replied · ${ticket.ticketNumber}`, body: `Your ticket "${ticket.subject}" has a new reply from the Swappy team.`, type: 'INFO', link: `/dashboard/tickets/${ticket.id}` });
        if (ticket.user?.email) {
          await enqueueEmail({
            to: ticket.user.email,
            content: ticketReplyEmail({ name: ticket.user.name, ticketNumber: ticket.ticketNumber, subject: ticket.subject, actorName: user.name, preview: parsed.data.message.slice(0, 240), link: `/dashboard/tickets/${ticket.id}` }),
            idempotencyKey: `ticket-reply:${createdMessage.id}`,
          });
        }
      }
      await audit({ userId: user.id, action: internal ? 'ticket.internal_note' : 'ticket.staff_reply', entity: 'SupportTicket', entityId: id, metadata: attachment ? { attachment: attachment.name } : undefined, ip });
      return ok({ replied: true, internal });
    }
    /* ------------------------------ Notifications -------------------------- */
    if (seg === 'notifications' && id === 'broadcast') {
      const parsed = z.object({ title: z.string().trim().min(2).max(120), body: z.string().trim().min(2).max(1000), link: z.string().trim().max(300).optional().nullable(), audience: z.enum(['all', 'customers']).optional() }).safeParse(body);
      if (!parsed.success) return fail(parsed.error.issues[0]?.message ?? 'Check the notification content.', 422);
      if (containsSupplierTerm(parsed.data.title) || containsSupplierTerm(parsed.data.body)) return fail('The announcement contains a restricted term. Write customer-safe text.', 422);
      const link = parsed.data.link?.trim() || null;
      if (link && !(link.startsWith('/') && !link.startsWith('//')) && !link.startsWith('https://')) return fail('The link must be an internal path or an https URL.', 422);
      const users = await prisma.user.findMany({ where: { status: 'ACTIVE', ...(parsed.data.audience === 'customers' ? { role: { key: 'CUSTOMER' } } : {}) }, select: { id: true } });
      if (users.length === 0) return fail('No active users in this audience.', 409);
      const result = await prisma.notification.createMany({ data: users.map((target) => ({ userId: target.id, title: parsed.data.title, body: parsed.data.body, type: 'INFO' as const, kind: 'ANNOUNCEMENT', link })) });
      await audit({ userId: user.id, action: 'notifications.broadcast', entity: 'Notification', metadata: { title: parsed.data.title, count: result.count, audience: parsed.data.audience ?? 'all' }, ip });
      return ok({ sent: result.count });
    }
    return fail('Unknown admin action.', 404);
  } catch (error) {
    if (error instanceof WalletError) return fail(error.message, error.status);
    if (error instanceof RefundError) return fail(error.message, error.status);
    if (error instanceof AdminTeamError) return fail(error.message, error.status);
    if (error instanceof ProvisioningError) return fail(error.message, 409);
    if (error instanceof PterodactylError) return fail(error.message, error.status && error.status >= 400 && error.status < 600 ? error.status : 502);
    console.error('[admin:api]', seg, id, action, error);
    return fail('The admin action failed. Check the server logs for details.', 500);
  }
}

export async function PATCH(request: NextRequest, context: { params: Promise<{ path: string[] }> }) {
  const user = await getCurrentUser();
  if (!user) return fail('Sign in first.', 401);
  if (!verifyCsrf(request)) return fail('Cross-site request blocked.', 403);
  const limited = await rateLimit(`admin-api:${user.id}`, 120, 60 * 1000);
  if (!limited.allowed) return tooMany(limited.retryAfter);
  const { path } = await context.params;
  const denied = guard(user, path[0]);
  if (denied) return denied;
  const body = await request.json().catch(() => ({}));
  const ip = getClientIp(request);
  const [seg, id, action] = path;

  try {
    if (seg === 'products' && id) {
      const parsed = productSchema.partial().safeParse(body);
      if (!parsed.success) return fail(parsed.error.issues[0]?.message ?? 'Check the product form.', 422);
      const product = await prisma.product.update({ where: { id }, data: buildProductData(parsed.data) as never });
      await invalidateCatalogCache();
      await audit({ userId: user.id, action: 'product.updated', entity: 'Product', entityId: id, ip });
      return ok(product);
    }
    if (seg === 'admins' && id === 'invite' && action) {
      const invite = await prisma.adminInvite.findUnique({ where: { id: action } });
      if (!invite) return fail('Invitation not found.', 404);
      if (invite.status !== 'PENDING') return fail('This invitation is not pending.', 409);
      await prisma.adminInvite.update({ where: { id: invite.id }, data: { status: 'REVOKED' } });
      await audit({ userId: user.id, action: 'admin.invite_revoked', entity: 'AdminInvite', entityId: invite.id, metadata: { email: invite.email }, ip });
      return ok({ revoked: true });
    }
    if (seg === 'admins' && id) {
      const parsed = z.object({ status: z.enum(['ACTIVE', 'SUSPENDED']).optional(), roleKey: z.enum(['SUPER_ADMIN', 'ADMIN', 'SUPPORT', 'BILLING']).optional() }).safeParse(body);
      if (!parsed.success) return fail('Check the administrator values.', 422);
      if (!parsed.data.status && !parsed.data.roleKey) return fail('Nothing to update.', 422);
      if (id === user.id) return fail('You cannot change your own administrator access.', 409);
      const target = await prisma.user.findUnique({ where: { id }, include: { role: true } });
      if (!target) return fail('Administrator not found.', 404);
      if (!target.role.isStaff) return fail('This account is not a staff account. Manage customers from Customers.', 409);
      const data: Record<string, unknown> = {};
      if (parsed.data.roleKey) {
        const role = await prisma.role.findUnique({ where: { key: parsed.data.roleKey } });
        if (!role || !role.isStaff) return fail('That staff role is not available.', 422);
        if (parsed.data.roleKey === 'SUPER_ADMIN' && user.role.key !== 'SUPER_ADMIN') {
          return fail('Only a Super Admin can grant the Super Admin role.', 403);
        }
        if (target.role.key === 'SUPER_ADMIN') {
          const superCount = await prisma.user.count({ where: { role: { key: 'SUPER_ADMIN' }, status: 'ACTIVE' } });
          if (superCount <= 1) return fail('At least one active Super Admin must remain.', 409);
        }
        data.roleId = role.id;
      }
      if (parsed.data.status) {
        if (parsed.data.status === 'SUSPENDED') {
          if (target.role.key === 'SUPER_ADMIN') return fail('Super Admin accounts cannot be suspended. Change the role first if needed.', 409);
        } else if (!parsed.data.roleKey && target.role.key === 'SUPER_ADMIN' && target.status !== 'ACTIVE') {
          data.status = 'ACTIVE';
        }
        data.status = parsed.data.status;
      }
      await prisma.$transaction([
        prisma.user.update({ where: { id }, data: data as never }),
        ...(parsed.data.status === 'SUSPENDED' ? [prisma.session.deleteMany({ where: { userId: id } })] : []),
      ]);
      await audit({ userId: user.id, action: parsed.data.status === 'SUSPENDED' ? 'admin.suspended' : parsed.data.roleKey ? 'admin.role_changed' : 'admin.activated', entity: 'User', entityId: id, metadata: { status: parsed.data.status ?? null, roleKey: parsed.data.roleKey ?? null }, ip });
      return ok({ updated: true });
    }
    if (seg === 'suppliers' && id) {
      const parsed = supplierSchema.partial().safeParse(body);
      if (!parsed.success) return fail(parsed.error.issues[0]?.message ?? 'Check the supplier form.', 422);
      if (parsed.data.baseUrl) {
        try { assertSafeOutboundUrl(parsed.data.baseUrl, 'Supplier base URL'); } catch (error) { return fail(error instanceof Error ? error.message : 'Invalid supplier base URL.', 422); }
      }
      const supplier = await prisma.supplier.update({ where: { id }, data: buildSupplierData(parsed.data) });
      await audit({ userId: user.id, action: 'supplier.updated', entity: 'Supplier', entityId: id, ip });
      return ok(supplier);
    }
    if (seg === 'pterodactyl' && id) {
      const parsed = panelSchema.partial().safeParse(body);
      if (!parsed.success) return fail(parsed.error.issues[0]?.message ?? 'Check the panel form.', 422);
      const data: Record<string, unknown> = {};
      if (parsed.data.name !== undefined) data.name = parsed.data.name;
      if (parsed.data.baseUrl !== undefined) {
        try {
          data.baseUrl = assertSafeOutboundUrl(parsed.data.baseUrl, 'Panel URL').toString().replace(/\/+$/, '');
        } catch (error) {
          return fail(error instanceof Error ? error.message : 'Invalid panel URL.', 422);
        }
      }
      if (parsed.data.applicationKey) data.applicationKeyEncrypted = encryptSecret(parsed.data.applicationKey);
      if (parsed.data.clientKey !== undefined) data.clientKeyEncrypted = parsed.data.clientKey ? encryptSecret(parsed.data.clientKey) : null;
      if (parsed.data.clientKeyNote !== undefined) data.clientKeyNote = parsed.data.clientKeyNote || null;
      if (parsed.data.isActive !== undefined) data.isActive = parsed.data.isActive;
      const panel = await prisma.pterodactylPanel.update({ where: { id }, data: data as never });
      await audit({ userId: user.id, action: 'pterodactyl.updated', entity: 'PterodactylPanel', entityId: id, ip });
      return ok({ id: panel.id });
    }
    if (seg === 'customers' && id) {
      const parsed = z.object({ status: z.enum(['ACTIVE', 'SUSPENDED']) }).safeParse(body);
      // Reuse the server-side authorization and validation rules; banning uses the dedicated audited actions.
      if (!parsed.success) return fail('Choose a valid account status.', 422);
      if (id === user.id) return fail('You cannot change the status of your own account.', 409);
      const target = await prisma.user.findUnique({ where: { id }, include: { role: true } });
      if (!target) return fail('Customer not found.', 404);
      if (target.role.key === 'SUPER_ADMIN') return fail('Super Admin accounts cannot be suspended.', 409);
      await prisma.$transaction([
        prisma.user.update({ where: { id }, data: { status: parsed.data.status } }),
        ...(parsed.data.status === 'SUSPENDED' ? [prisma.session.deleteMany({ where: { userId: id } })] : []),
      ]);
      await audit({ userId: user.id, action: `customer.${parsed.data.status.toLowerCase()}`, entity: 'User', entityId: id, metadata: { oldStatus: target.status, newStatus: parsed.data.status }, ip });
      await notify(id, { title: parsed.data.status === 'ACTIVE' ? 'Account reactivated' : 'Account suspended', body: parsed.data.status === 'ACTIVE' ? 'Your account is active again. You can sign in and use all services.' : 'Your account was suspended. Contact support for help.', type: parsed.data.status === 'ACTIVE' ? 'SUCCESS' : 'WARNING', kind: 'ACCOUNT_ANNOUNCEMENT', link: '/dashboard' }).catch(() => null);
      return ok({ status: parsed.data.status });
    }
    if (seg === 'coupons' && id) {
      const parsed = z.object({ isActive: z.boolean().optional(), description: z.string().trim().max(200).optional().nullable(), expiresAt: z.string().optional().nullable(), maxUses: z.number().int().min(1).max(1_000_000).optional().nullable() }).safeParse(body);
      if (!parsed.success) return fail('Check the coupon values.', 422);
      const coupon = await prisma.coupon.update({ where: { id }, data: { ...(parsed.data.isActive !== undefined ? { isActive: parsed.data.isActive } : {}), ...(parsed.data.description !== undefined ? { description: parsed.data.description || null } : {}), ...(parsed.data.maxUses !== undefined ? { maxUses: parsed.data.maxUses } : {}), ...(parsed.data.expiresAt !== undefined ? { expiresAt: parsed.data.expiresAt ? new Date(parsed.data.expiresAt) : null } : {}) } });
      await audit({ userId: user.id, action: 'coupon.updated', entity: 'Coupon', entityId: id, ip });
      return ok(coupon);
    }
    if (seg === 'affiliates' && id) {
      const parsed = z.object({ status: z.enum(['PENDING', 'ACTIVE', 'SUSPENDED']).optional(), commissionPercent: z.number().min(0).max(100).optional() }).safeParse(body);
      if (!parsed.success) return fail('Check the affiliate values.', 422);
      const affiliate = await prisma.affiliate.update({ where: { id }, data: { ...(parsed.data.status ? { status: parsed.data.status, ...(parsed.data.status === 'ACTIVE' ? { approvedAt: new Date() } : {}) } : {}), ...(parsed.data.commissionPercent !== undefined ? { commissionPercent: parsed.data.commissionPercent } : {}) } });
      if (parsed.data.status) await notify(affiliate.userId, { title: `Affiliate application ${parsed.data.status.toLowerCase()}`, body: parsed.data.status === 'ACTIVE' ? `Your affiliate account is active. Share your code ${affiliate.referralCode} to start earning.` : `Your affiliate account status is now ${parsed.data.status.toLowerCase()}.`, type: parsed.data.status === 'ACTIVE' ? 'SUCCESS' : 'WARNING', link: '/dashboard/affiliates' });
      await audit({ userId: user.id, action: 'affiliate.updated', entity: 'Affiliate', entityId: id, metadata: parsed.data, ip });
      return ok(affiliate);
    }
    if (seg === 'resellers' && id) {
      const parsed = z.object({ status: z.enum(['PENDING', 'ACTIVE', 'SUSPENDED', 'REJECTED']).optional(), wholesaleDiscountPercent: z.number().min(0).max(90).optional(), customMarginPercent: z.number().min(0).max(500).optional().nullable(), monthlyOrderLimit: z.number().int().min(1).max(1_000_000).optional(), rateLimitPerMinute: z.number().int().min(5).max(10_000).optional() }).safeParse(body);
      if (!parsed.success) return fail('Check the reseller values.', 422);
      const reseller = await prisma.reseller.update({ where: { id }, data: { ...(parsed.data.status ? { status: parsed.data.status, ...(parsed.data.status === 'ACTIVE' ? { approvedAt: new Date() } : {}) } : {}), ...(parsed.data.wholesaleDiscountPercent !== undefined ? { wholesaleDiscountPercent: parsed.data.wholesaleDiscountPercent } : {}), ...(parsed.data.customMarginPercent !== undefined ? { customMarginPercent: parsed.data.customMarginPercent } : {}), ...(parsed.data.monthlyOrderLimit !== undefined ? { monthlyOrderLimit: parsed.data.monthlyOrderLimit } : {}), ...(parsed.data.rateLimitPerMinute !== undefined ? { rateLimitPerMinute: parsed.data.rateLimitPerMinute } : {}) } });
      if (parsed.data.status) await notify(reseller.userId, { title: `Reseller account ${parsed.data.status.toLowerCase()}`, body: parsed.data.status === 'ACTIVE' ? 'Your reseller account is approved. Create API keys and start provisioning in the reseller dashboard.' : `Your reseller account status is now ${parsed.data.status.toLowerCase()}.`, type: parsed.data.status === 'ACTIVE' ? 'SUCCESS' : 'WARNING', link: '/reseller/dashboard' });
      await audit({ userId: user.id, action: 'reseller.updated', entity: 'Reseller', entityId: id, metadata: parsed.data, ip });
      return ok(reseller);
    }
    if (seg === 'resellers' && id && action === 'wallet') {
      const parsed = z.object({ amountUsd: z.number().min(-100000).max(100000).refine((value) => value !== 0, 'Amount cannot be zero.'), description: z.string().trim().min(3).max(200) }).safeParse(body);
      if (!parsed.success) return fail(parsed.error.issues[0]?.message ?? 'Check the deposit values.', 422);
      const amount = Math.round(parsed.data.amountUsd * 100) / 100;
      const reseller = await prisma.reseller.findUnique({ where: { id } });
      if (!reseller) return fail('Reseller not found.', 404);
      const { postResellerMovement, ResellerWalletError } = await import('@/lib/reseller');
      const { usdToMinor: toMinor } = await import('@/lib/wallet');
      let result: bigint | null;
      try {
        result = await prisma.$transaction(async (tx) => {
          const movement = await postResellerMovement(tx, {
            resellerId: id as string,
            amountMinor: toMinor(Math.abs(amount)),
            direction: amount > 0 ? 'CREDIT' : 'DEBIT',
            type: amount > 0 ? 'DEPOSIT' : 'DEBIT',
            description: `Admin reseller wallet ${amount > 0 ? 'deposit' : 'debit'}: ${parsed.data.description}`,
            txRef: `reseller-admin:${user.id}:${Date.now()}:${Math.random().toString(36).slice(2, 10)}`,
            createdById: user.id,
          });
          return movement.balanceMinor;
        });
      } catch (error) {
        if (error instanceof ResellerWalletError && error.status === 402) result = null;
        else throw error;
      }
      if (result === null) return fail('This debit would make the reseller wallet negative.', 409);
      await notify(reseller.userId, { title: 'Reseller wallet adjusted', body: `An administrator ${amount > 0 ? 'credited' : 'debited'} $${Math.abs(amount).toFixed(2)}: ${parsed.data.description}`, type: amount > 0 ? 'SUCCESS' : 'WARNING', link: '/reseller/dashboard' });
      await audit({ userId: user.id, action: 'reseller.wallet_adjusted', entity: 'Reseller', entityId: id, metadata: { amountUsd: amount }, ip });
      return ok({ walletBalanceUsd: Number(result) / 100, walletBalanceMinor: result.toString() });
    }
    if (seg === 'currency' && id === 'settings') {
      const parsed = z.object({ marginPercent: z.number().min(0).max(100).optional(), autoSync: z.boolean().optional() }).safeParse(body);
      if (!parsed.success) return fail('Margin must be between 0 and 100 percent.', 422);
      await getCurrencySettings();
      const settings = await prisma.currencySettings.update({ where: { id: 1 }, data: { ...(parsed.data.marginPercent !== undefined ? { marginPercent: parsed.data.marginPercent } : {}), ...(parsed.data.autoSync !== undefined ? { autoSync: parsed.data.autoSync } : {}) } });
      clearRatesCache();
      await audit({ userId: user.id, action: 'currency.settings_updated', entity: 'CurrencySettings', metadata: parsed.data, ip });
      return ok(settings);
    }
    if (seg === 'currency' && id === 'rates' && action) {
      if (!CURRENCY_CODES.includes(action as never)) return fail('Unsupported currency.', 422);
      const parsed = z.object({ rateFromUsd: z.number().min(0.0001).max(1_000_000).optional(), manualOverride: z.boolean().optional(), marginPercent: z.number().min(0).max(100).nullable().optional() }).safeParse(body);
      if (!parsed.success) return fail('Enter a valid rate.', 422);
      if (action === 'USD' && parsed.data.manualOverride) return fail('USD is the base currency and is always 1.', 422);
      const rate = await prisma.currencyRate.update({ where: { currency: action as never }, data: { ...(parsed.data.rateFromUsd !== undefined ? { rateFromUsd: parsed.data.rateFromUsd } : {}), ...(parsed.data.manualOverride !== undefined ? { manualOverride: parsed.data.manualOverride, source: parsed.data.manualOverride ? 'MANUAL' : 'AUTO' } : {}), ...(parsed.data.marginPercent !== undefined ? { marginPercent: parsed.data.marginPercent } : {}) } });
      clearRatesCache();
      await audit({ userId: user.id, action: 'currency.rate_updated', entity: 'CurrencyRate', entityId: action, metadata: parsed.data, ip });
      return ok(rate);
    }
    if (seg === 'tickets' && id) {
      const parsed = z.object({ status: z.enum(['OPEN', 'PENDING', 'ANSWERED', 'CLOSED']).optional(), priority: z.enum(['LOW', 'MEDIUM', 'HIGH', 'URGENT']).optional(), department: z.string().trim().max(40).optional(), assignedToId: z.string().nullable().optional() }).safeParse(body);
      if (!parsed.success) return fail('Check the ticket values.', 422);
      const ticket = await prisma.supportTicket.update({ where: { id }, data: parsed.data });
      await audit({ userId: user.id, action: 'ticket.updated', entity: 'SupportTicket', entityId: id, metadata: parsed.data, ip });
      return ok(ticket);
    }
    if (seg === 'pricing' && path.length === 1) {
      const tierSchema = z.object({
        id: z.enum(PRICING_TIER_IDS),
        name: z.string().trim().min(2).max(40),
        description: z.string().trim().max(240),
        multiplier: z.number().min(0.5).max(3),
        color: z.string().regex(/^#[0-9a-fA-F]{6}$/, 'Use a hex colour like #37e08a.'),
        benefits: z.array(z.string().trim().max(120)).max(8),
        featureLimits: z.array(z.string().trim().max(120)).max(8),
        minOrders: z.number().int().min(0).max(100000),
        minSpentUsd: z.number().min(0).max(10_000_000),
        requiresVerified: z.boolean(),
        resellerOnly: z.boolean(),
        active: z.boolean(),
      });
      const parsed = z
        .object({ tiers: z.array(tierSchema).length(5), minMultiplier: z.number().min(0.5).max(1), maxMultiplier: z.number().min(1).max(3) })
        .refine((data) => data.minMultiplier <= data.maxMultiplier, 'Minimum multiplier must not exceed the maximum.')
        .refine((data) => new Set(data.tiers.map((tier) => tier.id)).size === 5, 'All five pricing tiers are required.')
        .refine((data) => data.tiers.every((tier) => tier.multiplier >= data.minMultiplier && tier.multiplier <= data.maxMultiplier), 'Each tier multiplier must stay inside the allowed minimum and maximum.')
        .safeParse(body);
      if (!parsed.success) return fail(parsed.error.issues[0]?.message ?? 'Check the pricing tier values.', 422);
      const config = sanitizeTierConfig(parsed.data);
      await setSetting('pricing.tiers', config);
      await audit({ userId: user.id, action: 'pricing.tiers_updated', entity: 'Settings', entityId: 'pricing.tiers', metadata: { multipliers: config.tiers.map((tier) => ({ id: tier.id, multiplier: tier.multiplier, active: tier.active })) }, ip });
      return ok(config);
    }
    if (seg === 'homepage' && path.length === 1) {
      const parsed = z
        .object({
          announcement: z.string().trim().max(200),
          announcementHref: z.string().trim().max(300),
          heroEyebrow: z.string().trim().max(120),
          heroTitle: z.string().trim().max(120),
          heroHighlight: z.string().trim().max(120),
          heroDescription: z.string().trim().max(600),
          primaryCtaLabel: z.string().trim().max(40),
          primaryCtaHref: z.string().trim().max(300),
          secondaryCtaLabel: z.string().trim().max(40),
          secondaryCtaHref: z.string().trim().max(300),
          seoTitle: z.string().trim().max(70),
          seoDescription: z.string().trim().max(180),
          contactEmail: z.string().trim().email().max(120),
          footerBlurb: z.string().trim().max(300),
        })
        .partial()
        .safeParse(body);
      if (!parsed.success) return fail(parsed.error.issues[0]?.message ?? 'Check the homepage fields.', 422);
      const current = await getHomepageContent();
      const next = sanitizeHomepageContent({ ...current, ...parsed.data });
      await setSetting('homepage', next);
      await audit({ userId: user.id, action: 'homepage.updated', entity: 'Settings', entityId: 'homepage', metadata: { keys: Object.keys(parsed.data) }, ip });
      return ok(next);
    }
    if (seg === 'settings' && path.length === 1) {
      const parsed = z.object({
        siteName: z.string().trim().min(2).max(80).optional(),
        supportEmail: z.string().trim().email().max(120).optional(),
        taxPercent: z.number().min(0).max(50).optional(),
        invoiceFooter: z.string().trim().max(500).optional().nullable(),
        checkoutNotice: z.string().trim().max(500).optional().nullable(),
        testimonials: z.array(z.object({ name: z.string().trim().min(1).max(80), role: z.string().trim().max(80).optional(), quote: z.string().trim().min(5).max(600), rating: z.number().int().min(1).max(5).optional() })).max(24).optional(),
        walletTransfersEnabled: z.boolean().optional(),
        walletWithdrawalsEnabled: z.boolean().optional(),
        minWithdrawalUsd: z.number().min(1).max(100000).optional(),
        autoRenewEnabled: z.boolean().optional(),
        graceDays: z.number().int().min(0).max(30).optional(),
      }).safeParse(body);
      if (!parsed.success) return fail(parsed.error.issues[0]?.message ?? 'Check the settings form.', 422);
      const settingsKeyMap: Record<string, string> = {
        walletTransfersEnabled: 'wallet.transfersEnabled',
        walletWithdrawalsEnabled: 'wallet.withdrawalsEnabled',
        minWithdrawalUsd: 'wallet.minWithdrawalUsd',
        autoRenewEnabled: 'renewals.autoRenewEnabled',
        graceDays: 'renewals.graceDays',
      };
      for (const [key, value] of Object.entries(parsed.data)) {
        if (value !== undefined) await setSetting(settingsKeyMap[key] ?? key, value);
      }
      await audit({ userId: user.id, action: 'settings.updated', entity: 'Settings', metadata: { keys: Object.keys(parsed.data) }, ip });
      return ok({ saved: true });
    }
    return fail('Unknown admin update.', 404);
  } catch (error) {
    if (error instanceof PterodactylError) return fail(error.message, error.status && error.status >= 400 && error.status < 600 ? error.status : 502);
    console.error('[admin:api:patch]', seg, id, action, error);
    return fail('The update failed. Check the values and try again.', 500);
  }
}

export async function DELETE(_request: NextRequest, context: { params: Promise<{ path: string[] }> }) {
  const user = await getCurrentUser();
  if (!user) return fail('Sign in first.', 401);
  if (!verifyCsrf(_request)) return fail('Cross-site request blocked.', 403);
  const { path } = await context.params;
  const denied = guard(user, path[0]);
  if (denied) return denied;
  const [seg, id] = path;
  const ip = getClientIp(_request);
  try {
    if (seg === 'configurations' && id) {
      await prisma.productConfiguration.delete({ where: { id } });
      await invalidateCatalogCache();
      await audit({ userId: user.id, action: 'product.configuration_deleted', entity: 'ProductConfiguration', entityId: id, ip });
      return ok({ deleted: true });
    }
    if (seg === 'addons' && id) {
      await prisma.productAddon.delete({ where: { id } });
      await invalidateCatalogCache();
      await audit({ userId: user.id, action: 'product.addon_deleted', entity: 'ProductAddon', entityId: id, ip });
      return ok({ deleted: true });
    }
    if (seg === 'pterodactyl' && id) {
      const mappings = await prisma.pterodactylServerMapping.count({ where: { panelId: id } });
      if (mappings > 0) return fail('This panel still has provisioned servers mapped to it. Deactivate it instead of deleting it.', 409);
      await prisma.pterodactylPanel.delete({ where: { id } });
      await audit({ userId: user.id, action: 'pterodactyl.deleted', entity: 'PterodactylPanel', entityId: id, ip });
      return ok({ deleted: true });
    }
    if (seg === 'products' && id) {
      const product = await prisma.product.update({ where: { id }, data: { isActive: false, isFeatured: false } });
      await invalidateCatalogCache();
      await audit({ userId: user.id, action: 'product.archived', entity: 'Product', entityId: id, ip });
      return ok({ archived: true, id: product.id });
    }
    return fail('Unknown admin delete action. Products are archived instead of hard-deleted so existing order history stays intact.', 404);
  } catch (error) {
    console.error('[admin:api:delete]', seg, id, error);
    return fail('The delete failed. The record may be referenced by existing orders.', 409);
  }
}

/* --------------------------------- Schemas -------------------------------- */

const productSchema = z.object({
  slug: z.string().trim().toLowerCase().regex(/^[a-z0-9-]{2,60}$/, 'Slug must use lowercase letters, numbers and hyphens.'),
  name: z.string().trim().min(2).max(100),
  category: z.enum(['RDP', 'LINUX_VPS', 'WINDOWS_VPS', 'DEDICATED', 'GAME_SERVER', 'MINECRAFT', 'CUSTOM']),
  tagline: z.string().trim().max(200).optional(),
  description: z.string().trim().max(5000).optional(),
  basePriceUsd: z.number().min(0).max(1_000_000),
  setupFeeUsd: z.number().min(0).max(1_000_000).optional(),
  fulfillment: z.enum(['PTERODACTYL', 'SUPPLIER', 'MANUAL']).optional(),
  supplierId: z.string().nullable().optional(),
  supplierProductId: z.string().trim().max(120).nullable().optional(),
  supplierCostUsd: z.number().min(0).max(1_000_000).nullable().optional(),
  pterodactylPanelId: z.string().nullable().optional(),
  pterodactylLocationId: z.number().int().nullable().optional(),
  pterodactylNestId: z.number().int().nullable().optional(),
  eggId: z.number().int().nullable().optional(),
  locations: z.array(z.string().trim().min(1).max(80)).max(30).optional(),
  operatingSystems: z.array(z.string().trim().min(1).max(80)).max(30).optional(),
  features: z.array(z.string().trim().min(1).max(160)).max(30).optional(),
  isActive: z.boolean().optional(),
  isFeatured: z.boolean().optional(),
  sortOrder: z.number().int().min(0).max(10000).optional(),
  stock: z.number().int().min(0).max(1_000_000).nullable().optional(),
  supportedCycles: z.array(z.enum(['HOURLY', 'DAILY', 'MONTHLY', 'QUARTERLY', 'SEMIANNUAL', 'ANNUAL'])).min(1).max(6).optional(),
  billingDiscounts: z.record(z.number().min(0).max(90)).optional(),
  resellerPriceUsd: z.number().min(0).max(1_000_000).nullable().optional(),
  regionalPricing: z.record(z.number().min(0).max(1_000_000)).optional(),
  disabledTiers: z.array(z.enum(PRICING_TIER_IDS)).max(5).optional(),
});

function buildProductData(input: z.infer<typeof productSchema> | Partial<z.infer<typeof productSchema>>) {
  const data: Record<string, unknown> = {};
  const direct = ['slug', 'name', 'category', 'tagline', 'description', 'basePriceUsd', 'setupFeeUsd', 'fulfillment', 'supplierId', 'supplierProductId', 'supplierCostUsd', 'resellerPriceUsd', 'regionalPricing', 'pterodactylPanelId', 'pterodactylLocationId', 'pterodactylNestId', 'eggId', 'locations', 'operatingSystems', 'features', 'isActive', 'isFeatured', 'sortOrder', 'stock', 'supportedCycles', 'billingDiscounts', 'disabledTiers'] as const;
  for (const key of direct) {
    if (input[key] !== undefined) data[key] = input[key] === '' ? null : input[key];
  }
  return data;
}

const supplierSchema = z.object({
  name: z.string().trim().min(2).max(100),
  slug: z.string().trim().toLowerCase().regex(/^[a-z0-9-]{2,60}$/),
  driver: z.enum(['MANUAL', 'DATALIX', 'CUSTOM']).optional(),
  baseUrl: z.string().trim().url().max(300).optional().nullable().or(z.literal('')),
  apiKey: z.string().trim().max(500).optional().nullable(),
  apiSecret: z.string().trim().max(500).optional().nullable(),
  notes: z.string().trim().max(1000).optional().nullable(),
  isActive: z.boolean().optional(),
  autoProvision: z.boolean().optional(),
  priority: z.number().int().min(1).max(10000).optional(),
  fallbackSupplierId: z.string().nullable().optional(),
});

function buildSupplierData(input: z.infer<typeof supplierSchema> | Partial<z.infer<typeof supplierSchema>>) {
  const data: Record<string, unknown> = {};
  if (input.name !== undefined) data.name = input.name;
  if (input.slug !== undefined) data.slug = input.slug;
  if (input.driver !== undefined) data.driver = input.driver;
  if (input.baseUrl !== undefined) data.baseUrl = input.baseUrl || null;
  if (input.notes !== undefined) data.notes = input.notes || null;
  if (input.isActive !== undefined) data.isActive = input.isActive;
  if (input.autoProvision !== undefined) data.autoProvision = input.autoProvision;
  if (input.priority !== undefined) data.priority = input.priority;
  if (input.fallbackSupplierId !== undefined) data.fallbackSupplierId = input.fallbackSupplierId || null;
  if (input.apiKey !== undefined || input.apiSecret !== undefined) {
    data.credentialsEncrypted = input.apiKey || input.apiSecret ? encryptSecret(JSON.stringify({ apiKey: input.apiKey || '', apiSecret: input.apiSecret || '' })) : null;
  }
  return data;
}

const panelSchema = z.object({
  name: z.string().trim().min(2).max(80),
  baseUrl: z.string().trim().url('Enter a valid panel URL, for example https://panel.example.com.').max(300).transform((value) => value.replace(/\/+$/, '')),
  applicationKey: z.string().trim().min(10, 'Application API key is too short.').max(500).optional(),
  clientKey: z.string().trim().max(500).optional().nullable(),
  clientKeyNote: z.string().trim().max(300).optional().nullable(),
  isActive: z.boolean().optional(),
});

/* ------------------------- Order refund + other helpers ------------------- */

async function refundOrderToWallet(orderId: string, adminId: string, adminEmail: string) {
  return prisma.$transaction(async (tx) => {
    await tx.$queryRaw`SELECT id FROM "Order" WHERE id = ${orderId} FOR UPDATE`;
    const order = await tx.order.findUnique({ where: { id: orderId }, include: { services: { include: { pterodactylMapping: true } } } });
    if (!order) throw new Error('Order not found.');
    if (order.status === 'REFUNDED') throw new Error('This order was already refunded.');
    if (!['PAID', 'PROVISIONING', 'ACTIVE', 'SUSPENDED', 'EXPIRED', 'PROVISIONING_FAILED'].includes(order.status)) throw new Error('Only paid orders can be refunded.');
    const amountUsd = Number(order.baseTotalUsd);
    if (amountUsd <= 0) throw new Error('This order has no refundable amount.');
    await postWalletMovement({
      userId: order.userId,
      amountMinor: usdToMinor(order.baseTotalUsd),
      direction: 'CREDIT',
      type: 'REFUND',
      description: `Refund for order ${order.orderNumber} (processed by ${adminEmail})`,
      txRef: `refund:${orderId}`,
      counterAccount: 'REFUND_EXPENSE',
      reference: order.orderNumber,
      createdById: adminId,
      metadata: { orderId, orderNumber: order.orderNumber },
      db: tx,
    });
    await tx.order.update({ where: { id: orderId }, data: { status: 'REFUNDED' } });
    await tx.payment.updateMany({ where: { orderId, status: 'SUCCESS' }, data: { status: 'REFUNDED', failureReason: 'Refunded to wallet by administrator.' } });
    await tx.invoice.updateMany({ where: { orderId }, data: { status: 'REFUNDED' } });
    await tx.hostingService.updateMany({ where: { orderId, status: { notIn: ['TERMINATED'] } }, data: { status: 'CANCELLED', cancellationRequestedAt: new Date() } });
    await tx.backgroundJob.updateMany({ where: { type: 'PROVISION_ORDER', status: { in: ['PENDING', 'FAILED'] } }, data: { status: 'FAILED', error: 'Order refunded.' } });
    return { orderNumber: order.orderNumber, amountUsd, services: order.services.map((service) => ({ id: service.id, hasMapping: Boolean(service.pterodactylMapping) })) };
  }).then(async (result) => {
    // Terminate panel servers outside the DB transaction; failures are logged by the provider helper.
    for (const service of result.services) {
      if (service.hasMapping) await terminateHostingService(service.id).catch(() => null);
    }
    let userEmail: string | undefined;
    const order = await prisma.order.findUnique({ where: { id: orderId }, include: { user: { select: { id: true, email: true, name: true } } } });
    userEmail = order?.user.email;
    if (order) await notify(order.user.id, { title: 'Order refunded to wallet', body: `Order ${result.orderNumber} was refunded. $${result.amountUsd.toFixed(2)} was credited to your wallet.`, type: 'SUCCESS', link: '/dashboard/wallet' });
    if (order?.user.email) {
      await enqueueEmail({ to: order.user.email, content: refundEmail({ name: order.user.name, orderNumber: result.orderNumber, amount: `$${result.amountUsd.toFixed(2)} USD` }), idempotencyKey: `refund:${orderId}` });
    }
    return { ...result, userEmail };
  });
}

// Silence unused import in some build modes while keeping CURRENCIES available for future admin labels.
void CURRENCIES;
