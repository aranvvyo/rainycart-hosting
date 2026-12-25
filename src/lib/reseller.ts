import 'server-only';
import crypto from 'node:crypto';
import { NextRequest } from 'next/server';
import type { Reseller, ResellerApiKey } from '@prisma/client';
import { prisma } from './prisma';
import { sha256 } from './crypto';
import { fail, logApi } from './http';
import { createOrder, OrderPaymentError, PricingError, settleOrder } from './orders';
import { runJobs } from './jobs';

const KEY_PREFIX = 'rcr_live_';

export function generateResellerKey(): { plain: string; prefix: string; hash: string } {
  const plain = `${KEY_PREFIX}${crypto.randomBytes(24).toString('hex')}`;
  return { plain, prefix: plain.slice(0, KEY_PREFIX.length + 6), hash: sha256(plain) };
}

export type ResellerAuth = { reseller: Reseller; apiKey: ResellerApiKey };

export async function authenticateResellerRequest(request: NextRequest): Promise<{ context: ResellerAuth } | { response: Response }> {
  const raw = request.headers.get('x-api-key') || '';
  const started = Date.now();
  const path = new URL(request.url).pathname;
  const finish = async (status: number, message: string, code = 'unauthorized') => {
    await logApi({ source: 'reseller-api', method: request.method, path, statusCode: status, ok: false, durationMs: Date.now() - started, error: message });
    return { response: fail(message, status, { code }) };
  };
  if (!raw.startsWith(KEY_PREFIX) || raw.length < 20) return finish(401, 'Provide a valid reseller API key in the X-API-Key header.');
  const apiKey = await prisma.resellerApiKey.findUnique({ where: { keyHash: sha256(raw) }, include: { reseller: { include: { user: { select: { status: true } } } } } });
  if (!apiKey || !apiKey.isActive || apiKey.revokedAt) return finish(401, 'This API key is invalid or was revoked.');
  const { reseller, ...key } = apiKey;
  if (reseller.status !== 'ACTIVE') return finish(403, `The reseller account is ${reseller.status.toLowerCase()}. Orders and keys require an approved reseller account.`);
  if (reseller.user.status !== 'ACTIVE') return finish(403, 'The account that owns this reseller key is suspended.');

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

export async function logResellerRequest(request: NextRequest, status: number, ok: boolean, reference?: string | null, error?: string | null, startedAt?: number) {
  await logApi({
    source: 'reseller-api',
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
  billingCycle: 'MONTHLY' | 'QUARTERLY' | 'SEMIANNUAL' | 'ANNUAL';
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

  // Debit the reseller wallet and record a ledger entry atomically before settling the order.
  try {
    await prisma.$transaction(async (tx) => {
      await tx.$queryRaw`SELECT id FROM "Reseller" WHERE id = ${reseller.id} FOR UPDATE`;
      const fresh = await tx.reseller.findUnique({ where: { id: reseller.id } });
      if (!fresh) throw new ResellerOrderError('Reseller account not found.', 404);
      if (Number(fresh.walletBalanceUsd) + 0.0001 < amountUsd) throw new ResellerOrderError('Insufficient reseller wallet balance. Ask an administrator to add funds to your reseller wallet.', 402);
      const updated = await tx.reseller.update({ where: { id: reseller.id }, data: { walletBalanceUsd: { decrement: amountUsd } } });
      const wallet = await tx.wallet.upsert({ where: { userId: reseller.userId }, create: { userId: reseller.userId }, update: {} });
      await tx.walletTransaction.create({
        data: { walletId: wallet.id, userId: reseller.userId, type: 'DEBIT', amountUsd, balanceAfterUsd: wallet.balanceUsd, description: `Reseller order ${order.orderNumber} (${input.customerEmail || 'end customer'})`, reference: order.orderNumber },
      });
      await tx.payment.create({
        data: {
          userId: reseller.userId, orderId: order.id, invoiceId: order.invoice?.id ?? null, gateway: 'reseller_wallet', method: 'reseller_wallet', status: 'PENDING',
          currency: order.currency, amount: order.total, baseCurrencyAmount: order.baseTotalUsd, exchangeRate: order.exchangeRate,
          settlementCurrency: 'USD', settlementAmount: order.baseTotalUsd, settlementExchangeRate: 1, idempotencyKey: `reseller:${order.id}`,
        },
      });
      void updated;
    });
  } catch (error) {
    // Cancel the unpaid order so a failed wallet debit never leaves a payable wholesale invoice behind.
    await prisma.$transaction([
      prisma.order.update({ where: { id: order.id }, data: { status: 'CANCELLED' } }),
      prisma.invoice.updateMany({ where: { orderId: order.id, status: { in: ['OPEN', 'OVERDUE'] } }, data: { status: 'VOID' } }),
    ]).catch(() => null);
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
      await tx.$queryRaw`SELECT id FROM "Reseller" WHERE id = ${reseller.id} FOR UPDATE`;
      await tx.reseller.update({ where: { id: reseller.id }, data: { walletBalanceUsd: { increment: amountUsd } } });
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
