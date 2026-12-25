import 'server-only';
import crypto from 'node:crypto';
import { NextRequest } from 'next/server';
import type { Prisma, Reseller, ResellerApiKey } from '@prisma/client';
import { prisma } from './prisma';
import { sha256 } from './crypto';
import { fail, logApi } from './http';
import { createOrder, OrderPaymentError, PricingError, quoteForCheckout, settleOrder } from './orders';
import { runJobs } from './jobs';
import { addCycleDuration } from './format';
import { BILLING_CYCLES, type BillingCycleCode } from './constants';
import { computeRenewalUsd, RenewalError } from './renewals';
import { usdToMinor, minorToUsdString, minorToNumber } from './wallet';
import { generateInvoiceNumber } from './orders';
import { getEffectiveRate } from './currency';
import { notify } from './notifications';
import { unsuspendHostingService } from './provisioning/pterodactyl';

const KEY_PREFIX = 'rcr_live_';

export function generateResellerKey(): { plain: string; prefix: string; hash: string } {
  const plain = `${KEY_PREFIX}${crypto.randomBytes(24).toString('hex')}`;
  return { plain, prefix: plain.slice(0, KEY_PREFIX.length + 6), hash: sha256(plain) };
}

export type ResellerAuth = { reseller: Reseller; apiKey: ResellerApiKey };

export async function authenticateResellerRequest(request: NextRequest, requiredScope: 'read' | 'orders' | 'services' | 'billing' = 'read'): Promise<{ context: ResellerAuth } | { response: Response }> {
  const raw = request.headers.get('x-api-key') || '';
  const started = Date.now();
  const path = new URL(request.url).pathname;
  const finish = async (status: number, message: string, code = 'unauthorized', keyMeta?: { apiKeyId?: string; resellerId?: string }) => {
    await logApi({ source: 'reseller-api', apiKeyId: keyMeta?.apiKeyId ?? null, resellerId: keyMeta?.resellerId ?? null, method: request.method, path, statusCode: status, ok: false, durationMs: Date.now() - started, error: message });
    return { response: fail(message, status, { code }) };
  };
  if (!raw.startsWith(KEY_PREFIX) || raw.length < 20) return finish(401, 'Provide a valid reseller API key in the X-API-Key header.');
  const apiKey = await prisma.resellerApiKey.findUnique({ where: { keyHash: sha256(raw) }, include: { reseller: { include: { user: { select: { status: true } } } } } });
  if (!apiKey || !apiKey.isActive || apiKey.revokedAt) return finish(401, 'This API key is invalid or was revoked.');
  const { reseller, ...key } = apiKey;
  const meta = { apiKeyId: key.id, resellerId: reseller.id };
  if (reseller.status !== 'ACTIVE') return finish(403, `The reseller account is ${reseller.status.toLowerCase()}. Orders and keys require an approved reseller account.`, 'forbidden', meta);
  if (reseller.user.status !== 'ACTIVE') return finish(403, 'The account that owns this reseller key is suspended.', 'forbidden', meta);
  const scopes = key.scopes && key.scopes.length > 0 ? key.scopes : ['read', 'orders', 'services'];
  if (!scopes.includes('*') && !scopes.includes(requiredScope)) {
    return finish(403, `This API key does not have the '${requiredScope}' scope. Create a key with this scope in the reseller dashboard.`, 'insufficient_scope', meta);
  }

  const windowStart = new Date(Math.floor(Date.now() / 60000) * 60000);
  const usage = await prisma.resellerApiUsage.upsert({
    where: { apiKeyId_windowStart: { apiKeyId: key.id, windowStart } },
    create: { apiKeyId: key.id, windowStart, count: 1 },
    update: { count: { increment: 1 } },
  });
  if (usage.count > reseller.rateLimitPerMinute) {
    return finish(429, `Rate limit exceeded: ${reseller.rateLimitPerMinute} requests per minute for this reseller account. Retry in the next minute.`, 'rate_limited');
  }
  await prisma.resellerApiKey.update({ where: { id: key.id }, data: { requestCount: { increment: 1 }, lastUsedAt: new Date() } }).catch(() => null);
  return { context: { reseller, apiKey: key } };
}

export async function logResellerRequest(request: NextRequest, status: number, ok: boolean, reference?: string | null, error?: string | null, startedAt?: number, meta?: { apiKeyId?: string; resellerId?: string }) {
  await logApi({
    source: 'reseller-api',
    apiKeyId: meta?.apiKeyId ?? null,
    resellerId: meta?.resellerId ?? null,
    method: request.method,
    path: new URL(request.url).pathname,
    statusCode: status,
    ok,
    durationMs: startedAt ? Date.now() - startedAt : null,
    reference: reference ?? null,
    error: error ?? null,
  }).catch(() => null);
}

export interface ResellerOrderInput {
  productSlug: string;
  configurationId?: string | null;
  addonIds?: string[];
  billingCycle: 'HOURLY' | 'DAILY' | 'MONTHLY' | 'QUARTERLY' | 'SEMIANNUAL' | 'ANNUAL';
  location?: string | null;
  operatingSystem?: string | null;
  gameVersion?: string | null;
  customerEmail?: string | null;
  customerName?: string | null;
  idempotencyKey?: string | null;
}

export class ResellerOrderError extends Error {
  status: number;
  constructor(message: string, status = 400) {
    super(message);
    this.name = 'ResellerOrderError';
    this.status = status;
  }
}

export class ResellerWalletError extends Error {
  status: number;
  constructor(message: string, status = 400) {
    super(message);
    this.name = 'ResellerWalletError';
    this.status = status;
  }
}

/**
 * Posts a reseller wallet movement (integer minor units) inside a DB transaction.
 * The Reseller row is locked FOR UPDATE, balances can never go negative, and txRef prevents duplicates.
 */
export async function postResellerMovement(tx: Prisma.TransactionClient, input: {
  resellerId: string;
  amountMinor: bigint;
  direction: 'CREDIT' | 'DEBIT';
  type: string;
  description: string;
  txRef: string;
  reference?: string | null;
  orderId?: string | null;
  createdById?: string | null;
}) {
  if (input.amountMinor <= 0n) throw new ResellerWalletError('Movement amount must be positive.');
  const existing = await tx.resellerTransaction.findUnique({ where: { txRef: input.txRef } });
  if (existing) return { duplicate: true as const, transaction: existing, balanceMinor: existing.balanceAfterMinor };
  await tx.$queryRaw`SELECT id FROM "Reseller" WHERE id = ${input.resellerId} FOR UPDATE`;
  const reseller = await tx.reseller.findUnique({ where: { id: input.resellerId } });
  if (!reseller) throw new ResellerWalletError('Reseller account not found.', 404);
  const currentMinor = usdToMinor(reseller.walletBalanceUsd);
  const next = input.direction === 'CREDIT' ? currentMinor + input.amountMinor : currentMinor - input.amountMinor;
  if (next < 0n) throw new ResellerWalletError('Insufficient reseller wallet balance. Ask an administrator to add funds to your reseller wallet.', 402);
  await tx.reseller.update({ where: { id: reseller.id }, data: { walletBalanceUsd: minorToUsdString(next) } });
  const transaction = await tx.resellerTransaction.create({
    data: {
      resellerId: reseller.id,
      type: input.type,
      amountMinor: input.amountMinor,
      amountUsd: minorToUsdString(input.amountMinor),
      balanceAfterMinor: next,
      balanceAfterUsd: minorToUsdString(next),
      description: input.description,
      reference: input.reference ?? null,
      txRef: input.txRef,
      orderId: input.orderId ?? null,
      createdById: input.createdById ?? null,
    },
  });
  return { duplicate: false as const, transaction, balanceMinor: next };
}

/**
 * Creates a reseller order at wholesale pricing, debits the reseller wallet in a locked transaction,
 * marks the order paid and queues provisioning. Idempotency keys make repeated requests safe.
 */
export async function placeResellerOrder(reseller: Reseller, input: ResellerOrderInput) {
  const monthStart = new Date(Date.UTC(new Date().getUTCFullYear(), new Date().getUTCMonth(), 1));
  const monthlyOrders = await prisma.order.count({ where: { resellerId: reseller.id, createdAt: { gte: monthStart } } });
  const idempotency = input.idempotencyKey ? `reseller:${reseller.id}:${input.idempotencyKey}` : null;
  const existingByKey = idempotency ? await prisma.order.findUnique({ where: { idempotencyKey: idempotency }, include: { items: true, services: true } }) : null;
  if (existingByKey) {
    if (existingByKey.userId !== reseller.userId) throw new ResellerOrderError('Idempotency key is already in use.', 409);
    return { order: existingByKey, alreadyProcessed: true, wholesaleDiscountPercent: Number(reseller.wholesaleDiscountPercent) };
  }
  if (monthlyOrders >= reseller.monthlyOrderLimit) throw new ResellerOrderError(`Monthly order limit reached (${reseller.monthlyOrderLimit}). Contact RainyCart to raise your limit.`, 429);

  let retailQuoteUsd: number | null = null;
  try {
    const quote = await quoteForCheckout({
      productSlug: input.productSlug,
      configurationId: input.configurationId ?? null,
      addonIds: input.addonIds ?? [],
      billingCycle: input.billingCycle,
      currency: 'USD',
      location: input.location ?? null,
      operatingSystem: input.operatingSystem ?? null,
      gameVersion: input.gameVersion ?? null,
    } as never).catch(() => null);
    if (quote?.quote) retailQuoteUsd = quote.quote.baseTotalUsd;
  } catch {
    retailQuoteUsd = null;
  }
  let order;
  try {
    order = await createOrder({
      userId: reseller.userId,
      productSlug: input.productSlug,
      configurationId: input.configurationId ?? null,
      addonIds: input.addonIds ?? [],
      billingCycle: input.billingCycle,
      currency: 'USD',
      location: input.location ?? null,
      operatingSystem: input.operatingSystem ?? null,
      gameVersion: input.gameVersion ?? null,
      resellerId: reseller.id,
      wholesaleDiscountPercent: Number(reseller.wholesaleDiscountPercent),
      customerEmail: input.customerEmail ?? null,
      customerName: input.customerName ?? null,
      idempotencyKey: idempotency,
      requireEmailVerified: false,
      notes: `Reseller order for ${input.customerName || 'end customer'} (${input.customerEmail || 'no email provided'})`,
    });
  } catch (error) {
    if (error instanceof PricingError) throw new ResellerOrderError(error.message, 422);
    throw error;
  }
  if (order.status !== 'PENDING_PAYMENT' && order.status !== 'FAILED') {
    return { order, alreadyProcessed: true, wholesaleDiscountPercent: Number(reseller.wholesaleDiscountPercent) };
  }
  const amountUsd = Number(order.baseTotalUsd);

  // Debit the reseller wallet using its own ledger atomically before settling the order.
  const retailUsd = retailQuoteUsd ?? amountUsd;
  const profitUsd = Math.max(0, Math.round((retailUsd - amountUsd) * 100) / 100);
  try {
    await prisma.$transaction(async (tx) => {
      await postResellerMovement(tx, {
        resellerId: reseller.id,
        amountMinor: usdToMinor(order.baseTotalUsd),
        direction: 'DEBIT',
        type: 'ORDER_DEBIT',
        description: `Reseller order ${order.orderNumber} (${input.customerEmail || 'end customer'})`,
        txRef: `reseller-order:${order.id}`,
        reference: order.orderNumber,
        orderId: order.id,
      });
      await tx.payment.create({
        data: {
          userId: reseller.userId, orderId: order.id, invoiceId: order.invoice?.id ?? null, gateway: 'reseller_wallet', method: 'reseller_wallet', status: 'PENDING',
          currency: order.currency, amount: order.total, baseCurrencyAmount: order.baseTotalUsd, exchangeRate: order.exchangeRate,
          settlementCurrency: 'USD', settlementAmount: order.baseTotalUsd, settlementExchangeRate: 1, idempotencyKey: `reseller:${order.id}`,
        },
      });
      await tx.order.update({ where: { id: order.id }, data: { resellerRetailUsd: retailUsd, resellerProfitUsd: profitUsd } });
    });
  } catch (error) {
    // Cancel the unpaid order so a failed wallet debit never leaves a payable wholesale invoice behind.
    await prisma.$transaction([
      prisma.order.update({ where: { id: order.id }, data: { status: 'CANCELLED' } }),
      prisma.invoice.updateMany({ where: { orderId: order.id, status: { in: ['OPEN', 'OVERDUE'] } }, data: { status: 'VOID' } }),
    ]).catch(() => null);
    if (error instanceof ResellerWalletError) throw new ResellerOrderError(error.message, error.status);
    if (error instanceof ResellerOrderError) throw error;
    throw error;
  }

  try {
    const payment = await prisma.payment.findUnique({ where: { idempotencyKey: `reseller:${order.id}` } });
    if (!payment) throw new Error('Reseller payment record missing.');
    await settleOrder(order.id, { gateway: 'reseller_wallet', paymentId: payment.id, providerOrderId: order.orderNumber, raw: { source: 'reseller-wallet' } });
  } catch (error) {
    // Refund the reseller wallet if settlement fails unexpectedly.
    await prisma.$transaction(async (tx) => {
      await postResellerMovement(tx, {
        resellerId: reseller.id,
        amountMinor: usdToMinor(order.baseTotalUsd),
        direction: 'CREDIT',
        type: 'ORDER_REFUND',
        description: `Refund for failed reseller settlement ${order.orderNumber}`,
        txRef: `reseller-order-refund:${order.id}`,
        reference: order.orderNumber,
        orderId: order.id,
      });
      await tx.order.update({ where: { id: order.id }, data: { status: 'FAILED', provisioningError: error instanceof Error ? error.message.slice(0, 500) : 'Reseller settlement failed.' } });
      await tx.payment.updateMany({ where: { orderId: order.id, idempotencyKey: `reseller:${order.id}` }, data: { status: 'FAILED', failureReason: 'Settlement failed; reseller wallet refunded.' } });
    }).catch(() => null);
    if (error instanceof OrderPaymentError) throw new ResellerOrderError(error.message, 402);
    throw error;
  }

  // Kick the queue so Pterodactyl provisioning starts immediately; workers also process it later.
  await runJobs({ limit: 2 }).catch(() => null);
  const fresh = await prisma.order.findUnique({ where: { id: order.id }, include: { items: true, services: true, payments: { where: { status: 'SUCCESS' }, take: 1 } } });
  return { order: fresh ?? order, alreadyProcessed: false, wholesaleDiscountPercent: Number(reseller.wholesaleDiscountPercent) };
}


/** Returns reseller wallet, profit and usage summary for APIs/dashboard. */
export async function getResellerSummary(resellerId: string) {
  const reseller = await prisma.reseller.findUnique({ where: { id: resellerId } });
  if (!reseller) throw new ResellerOrderError('Reseller not found.', 404);
  const monthStart = new Date(Date.UTC(new Date().getUTCFullYear(), new Date().getUTCMonth(), 1));
  const [profit, monthOrders, totalOrders, activeServices, totalServices, transactions, recentOrders] = await Promise.all([
    prisma.order.aggregate({ where: { resellerId }, _sum: { resellerProfitUsd: true, resellerRetailUsd: true, baseTotalUsd: true }, _count: { _all: true } }),
    prisma.order.count({ where: { resellerId, createdAt: { gte: monthStart } } }),
    prisma.order.count({ where: { resellerId } }),
    prisma.hostingService.count({ where: { resellerId, status: { in: ['ACTIVE', 'SUSPENDED'] } } }),
    prisma.hostingService.count({ where: { resellerId } }),
    prisma.resellerTransaction.findMany({ where: { resellerId }, orderBy: { createdAt: 'desc' }, take: 50 }),
    prisma.order.findMany({ where: { resellerId }, orderBy: { createdAt: 'desc' }, take: 10, select: { id: true, orderNumber: true, status: true, baseTotalUsd: true, resellerRetailUsd: true, resellerProfitUsd: true, customerEmail: true, customerName: true, createdAt: true } }),
  ]);
  const customers = await prisma.order.findMany({ where: { resellerId, customerEmail: { not: null } }, distinct: ['customerEmail'], select: { customerEmail: true, customerName: true }, take: 500 });
  return {
    reseller: {
      id: reseller.id,
      companyName: reseller.companyName,
      status: reseller.status,
      wholesaleDiscountPercent: Number(reseller.wholesaleDiscountPercent),
      customMarginPercent: reseller.customMarginPercent === null ? null : Number(reseller.customMarginPercent),
      walletBalanceUsd: Number(reseller.walletBalanceUsd),
      walletBalanceMinor: usdToMinor(reseller.walletBalanceUsd).toString(),
      monthlyOrderLimit: reseller.monthlyOrderLimit,
      rateLimitPerMinute: reseller.rateLimitPerMinute,
    },
    profit: {
      totalProfitUsd: Number(profit._sum.resellerProfitUsd ?? 0),
      totalRetailUsd: Number(profit._sum.resellerRetailUsd ?? 0),
      totalWholesaleUsd: Number(profit._sum.baseTotalUsd ?? 0),
      orders: totalOrders,
      monthlyOrders: monthOrders,
      monthlyOrderLimit: reseller.monthlyOrderLimit,
    },
    services: { active: activeServices, total: totalServices },
    customers: { count: customers.length, list: customers.map((c) => ({ email: c.customerEmail, name: c.customerName })) },
    recentOrders: recentOrders.map((order) => ({
      id: order.id,
      orderNumber: order.orderNumber,
      status: order.status,
      wholesaleUsd: Number(order.baseTotalUsd),
      retailUsd: Number(order.resellerRetailUsd ?? 0),
      profitUsd: Number(order.resellerProfitUsd ?? 0),
      customerEmail: order.customerEmail,
      customerName: order.customerName,
      createdAt: order.createdAt,
    })),
    transactions: transactions.map((transaction) => ({
      id: transaction.id,
      type: transaction.type,
      amountUsd: Number(transaction.amountUsd),
      amountMinor: transaction.amountMinor.toString(),
      balanceAfterUsd: Number(transaction.balanceAfterUsd),
      balanceAfterMinor: transaction.balanceAfterMinor.toString(),
      description: transaction.description,
      reference: transaction.reference,
      orderId: transaction.orderId,
      createdAt: transaction.createdAt,
    })),
  };
}

/** Renews one of the reseller's services, paid from the reseller wallet at the stored wholesale price. */
export async function renewResellerService(input: { reseller: Reseller; serviceId: string; idempotencyKey?: string | null }) {
  const service = await prisma.hostingService.findFirst({ where: { id: input.serviceId, resellerId: input.reseller.id }, include: { pterodactylMapping: true } });
  if (!service) throw new ResellerOrderError('Service not found.', 404);
  if (['CANCELLED', 'TERMINATED'].includes(service.status)) throw new ResellerOrderError('This service is cancelled and cannot be renewed.', 409);
  if (!service.nextDueAt) throw new ResellerOrderError('This service is not active yet. Renewals open after provisioning.', 409);
  const dueAt = service.nextDueAt;
  const requestKey = input.idempotencyKey?.trim() ? `reseller-request:${input.reseller.id}:${input.idempotencyKey.trim().slice(0, 80)}` : null;
  const periodKey = `reseller-renew:${service.id}:${dueAt.toISOString()}`;
  const idempotencyKey = requestKey ?? periodKey;
  const existing = requestKey
    ? await prisma.renewal.findUnique({ where: { idempotencyKey: requestKey }, include: { invoice: true } })
    : await prisma.renewal.findUnique({ where: { idempotencyKey: periodKey }, include: { invoice: true } });
  if (existing && existing.status === 'PAID' && existing.invoice) {
    return { alreadyProcessed: true, invoiceNumber: existing.invoice.invoiceNumber, invoiceId: existing.invoice.id, amountUsd: Number(existing.amountUsd), nextDueAt: service.nextDueAt.toISOString() };
  }
  const existingPeriod = await prisma.renewal.findFirst({ where: { serviceId: service.id, dueAt, status: 'PAID' }, include: { invoice: true } });
  if (existingPeriod && existingPeriod.invoice) {
    return { alreadyProcessed: true, invoiceNumber: existingPeriod.invoice.invoiceNumber, invoiceId: existingPeriod.invoice.id, amountUsd: Number(existingPeriod.amountUsd), nextDueAt: service.nextDueAt.toISOString() };
  }
  const amountUsd = await computeRenewalUsd(service).catch(() => 0);
  if (amountUsd <= 0) throw new ResellerOrderError('Renewal pricing is unavailable for this service. Contact support.', 409);
  const cycle = ((service.configuration as Record<string, unknown> | null)?.billingCycle as BillingCycleCode | undefined) ?? (service.billingCycle as BillingCycleCode);
  const meta = BILLING_CYCLES[cycle] ?? BILLING_CYCLES.MONTHLY;
  const rate = await getEffectiveRate(service.currency as 'USD');
  const total = Math.round(amountUsd * rate * 100) / 100;
  const nextDueAt = addCycleDuration(new Date(Math.max(Date.now(), dueAt.getTime())), meta === BILLING_CYCLES.HOURLY ? 'HOURLY' : meta === BILLING_CYCLES.DAILY ? 'DAILY' : cycle in BILLING_CYCLES ? cycle : 'MONTHLY');
  const invoiceNumber = generateInvoiceNumber();

  const result = await prisma.$transaction(async (tx) => {
    await tx.$queryRaw`SELECT id FROM "HostingService" WHERE id = ${service.id} FOR UPDATE`;
    const fresh = await tx.hostingService.findUniqueOrThrow({ where: { id: service.id } });
    if (!fresh.nextDueAt || fresh.nextDueAt.getTime() !== dueAt.getTime()) throw new ResellerOrderError('This service was already renewed or changed. Refresh and try again.', 409);
    try {
      await postResellerMovement(tx, {
        resellerId: input.reseller.id,
        amountMinor: usdToMinor(amountUsd),
        direction: 'DEBIT',
        type: 'RENEWAL_DEBIT',
        description: `Service renewal ${invoiceNumber} · ${service.name}`,
        txRef: idempotencyKey,
        reference: invoiceNumber,
      });
    } catch (error) {
      if (error instanceof ResellerWalletError) throw new ResellerOrderError(error.message, error.status);
      throw error;
    }
    const invoice = await tx.invoice.create({
      data: {
        invoiceNumber,
        userId: service.userId,
        status: 'PAID',
        currency: service.currency,
        subtotal: total,
        discount: 0,
        tax: 0,
        total,
        exchangeRate: rate,
        baseTotalUsd: amountUsd,
        lineItems: [{ label: `Reseller renewal — ${service.name}`, detail: meta.label, baseUsd: amountUsd, amount: total }] as unknown as object,
        dueAt,
        paidAt: new Date(),
        notes: `Reseller wallet renewal for service ${service.id}`,
      },
    });
    await tx.renewal.upsert({
      where: { idempotencyKey },
      create: { serviceId: service.id, userId: service.userId, invoiceId: invoice.id, dueAt, amountUsd, status: 'PAID', paidAt: new Date(), idempotencyKey, gateway: 'reseller_wallet' },
      update: { invoiceId: invoice.id, status: 'PAID', paidAt: new Date() },
    });
    await tx.hostingService.update({ where: { id: service.id }, data: { nextDueAt, cancellationRequestedAt: null } });
    return { invoice, amountUsd, previousStatus: fresh.status };
  });

  if (service.pterodactylMapping && ['SUSPENDED', 'EXPIRED'].includes(result.previousStatus)) {
    await unsuspendHostingService(service.id).catch(() => null);
  }
  await notify(service.userId, { title: 'Service renewed', body: `${service.name} was renewed by your reseller until ${nextDueAt.toLocaleDateString('en-GB')}.`, type: 'SUCCESS', link: '/dashboard/invoices' });
  return { alreadyProcessed: false, invoiceNumber, invoiceId: result.invoice.id, amountUsd, nextDueAt: nextDueAt.toISOString() };
}

/** Requests cancellation of a reseller-owned service. Ownership is enforced by resellerId. */
export async function cancelResellerService(input: { reseller: Reseller; serviceId: string; reason?: string | null }) {
  const service = await prisma.hostingService.findFirst({ where: { id: input.serviceId, resellerId: input.reseller.id } });
  if (!service) throw new ResellerOrderError('Service not found.', 404);
  if (['CANCELLED', 'TERMINATED'].includes(service.status)) throw new ResellerOrderError('This service is already cancelled.', 409);
  if (service.cancellationRequestedAt) return { requested: true, alreadyRequested: true, requestedAt: service.cancellationRequestedAt.toISOString() };
  const updated = await prisma.hostingService.update({ where: { id: service.id }, data: { cancellationRequestedAt: new Date() } });
  await prisma.auditLog.create({ data: { action: 'reseller.service_cancel_requested', entity: 'HostingService', entityId: service.id, metadata: { resellerId: input.reseller.id, reason: input.reason ?? null } } });
  return { requested: true, alreadyRequested: false, requestedAt: updated.cancellationRequestedAt?.toISOString() ?? null };
}

/** Backfills reseller profit fields for older reseller orders that predate profit tracking. */
export async function syncResellerProfit(): Promise<{ updated: number }> {
  const orders = await prisma.order.findMany({ where: { resellerId: { not: null }, resellerProfitUsd: null }, include: { items: true, reseller: true }, take: 500 });
  let updated = 0;
  for (const order of orders) {
    if (!order.reseller) continue;
    const wholesale = 1 - Number(order.reseller.wholesaleDiscountPercent) / 100;
    const retail = wholesale > 0.05 ? Number(order.baseTotalUsd) / wholesale : Number(order.baseTotalUsd);
    const profit = Math.max(0, Math.round((retail - Number(order.baseTotalUsd)) * 100) / 100);
    await prisma.order.update({ where: { id: order.id }, data: { resellerRetailUsd: Math.round(retail * 100) / 100, resellerProfitUsd: profit } });
    updated += 1;
  }
  return { updated };
}

