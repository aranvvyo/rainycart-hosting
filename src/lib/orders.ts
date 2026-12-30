import 'server-only';
import crypto from 'node:crypto';
import type { BillingCycle, Currency, OrderStatus, Prisma } from '@prisma/client';
import { prisma } from './prisma';
import {
  BILLING_CYCLES,
  ALL_BILLING_CYCLE_CODES,
  type BillingCycleCode,
  type CurrencyCode,
  type ProductCategoryCode,
} from './constants';
import { getEffectiveRates, getEffectiveRate } from './currency';
import { getTaxPercent } from './settings';
import { getPricingTierConfig } from './pricing-tiers-server';
import { tierEligibility, type TierEligibilityContext } from './pricing-tiers';
import { isTierDisabledForProduct } from './media';
import {
  calculateQuote,
  PricingError,
  resolveProductForPricing,
  type PricingCoupon,
  type Quote,
} from './pricing';
import { audit } from './http';
import { notify } from './notifications';
import { postWalletMovement, usdToMinor, WalletError } from './wallet';
import { enqueueEmail } from './email-queue';
import { orderConfirmationEmail, paymentConfirmationEmail, walletEmail } from './email-templates';

export { PricingError };

const ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';

function randomCode(length: number): string {
  const bytes = crypto.randomBytes(length);
  let out = '';
  for (let i = 0; i < length; i += 1) out += ALPHABET[bytes[i] % ALPHABET.length];
  return out;
}

export function generateOrderNumber(): string {
  const now = new Date();
  const y = String(now.getUTCFullYear()).slice(2);
  const m = String(now.getUTCMonth() + 1).padStart(2, '0');
  return `RC-${y}${m}-${randomCode(6)}`;
}

export function generateInvoiceNumber(): string {
  const now = new Date();
  return `INV-${now.getUTCFullYear()}${String(now.getUTCMonth() + 1).padStart(2, '0')}-${randomCode(6)}`;
}

export interface CreateOrderParams {
  userId: string;
  productSlug: string;
  configurationId?: string | null;
  addonIds?: string[];
  billingCycle: BillingCycleCode;
  currency: CurrencyCode;
  location?: string | null;
  operatingSystem?: string | null;
  gameVersion?: string | null;
  couponCode?: string | null;
  /** Selected pricing profile. Resolved and validated on the server. */
  tierId?: string | null;
  resellerId?: string | null;
  wholesaleDiscountPercent?: number;
  customerEmail?: string | null;
  customerName?: string | null;
  notes?: string | null;
  idempotencyKey?: string | null;
  ip?: string | null;
  requireEmailVerified?: boolean;
}

function couponToPricing(coupon: {
  code: string;
  type: 'PERCENT' | 'FIXED';
  value: Prisma.Decimal;
  minOrderUsd: Prisma.Decimal;
}): PricingCoupon {
  return {
    code: coupon.code,
    type: coupon.type,
    value: Number(coupon.value),
    minOrderUsd: Number(coupon.minOrderUsd),
  };
}

/**
 * Loads a customer's real eligibility signals for pricing profiles.
 * Used by both the checkout page (display) and the server quote/order (enforcement).
 */
export async function getTierEligibilityContext(userId?: string | null): Promise<TierEligibilityContext> {
  if (!userId) return { loggedIn: false, emailVerified: false, paidOrders: 0, spentUsd: 0, isReseller: false };
  const [user, paidOrders, payments, reseller] = await Promise.all([
    prisma.user.findUnique({ where: { id: userId }, select: { emailVerifiedAt: true } }),
    prisma.order.count({ where: { userId, status: { in: ['PAID', 'PROVISIONING', 'ACTIVE', 'SUSPENDED', 'EXPIRED'] } } }),
    prisma.payment.aggregate({ where: { userId, status: 'SUCCESS' }, _sum: { baseCurrencyAmount: true } }),
    prisma.reseller.findUnique({ where: { userId }, select: { status: true } }),
  ]);
  return {
    loggedIn: true,
    emailVerified: Boolean(user?.emailVerifiedAt),
    paidOrders,
    spentUsd: Number(payments._sum.baseCurrencyAmount ?? 0),
    isReseller: reseller?.status === 'ACTIVE',
  };
}

/** Server-side resolution of a pricing profile: exists, active, eligible. Never trusts a client price. */
export async function resolveSelectedTier(tierId: string | null | undefined, ctx: TierEligibilityContext): Promise<{ id: string; name: string; multiplier: number } | null> {
  if (!tierId) return null;
  const config = await getPricingTierConfig();
  const tier = config.tiers.find((item) => item.id === tierId);
  if (!tier) throw new PricingError('This pricing profile does not exist.');
  const eligibility = tierEligibility(tier, ctx);
  if (!eligibility.eligible) throw new PricingError(eligibility.reason ?? 'This pricing profile is not available for your account.');
  return { id: tier.id, name: tier.name, multiplier: tier.multiplier };
}

/** Recomputes the full quote on the server with current prices, FX and coupon rules. */
export async function quoteForCheckout(params: {
  productSlug: string;
  configurationId?: string | null;
  addonIds?: string[];
  billingCycle: BillingCycleCode;
  currency: CurrencyCode;
  couponCode?: string | null;
  wholesaleDiscountPercent?: number;
  tierId?: string | null;
  userId?: string | null;
}): Promise<{ quote: Quote; locationOptions: string[]; osOptions: string[]; productName: string; appliedCoupon: PricingCoupon | null }> {
  const [product, rates, taxPercent, tierCtx] = await Promise.all([
    prisma.product.findFirst({
      where: { slug: params.productSlug, isActive: true },
      include: {
        configurations: { orderBy: { sortOrder: 'asc' } },
        addons: { where: { isActive: true }, orderBy: { sortOrder: 'asc' } },
      },
    }),
    getEffectiveRates(),
    getTaxPercent(),
    getTierEligibilityContext(params.userId),
  ]);
  if (!product) throw new PricingError('This product is not available.');
  if (!ALL_BILLING_CYCLE_CODES.includes(params.billingCycle)) throw new PricingError('Invalid billing cycle.');
  if (!(params.currency in rates.rates)) throw new PricingError('Unsupported currency.');
  const tier = await resolveSelectedTier(params.tierId, tierCtx);
  if (tier && isTierDisabledForProduct(product.disabledTiers, tier.id)) {
    throw new PricingError(`${tier.name} pricing is not available for this product.`);
  }

  let coupon: PricingCoupon | null = null;
  if (params.couponCode?.trim()) {
    const code = params.couponCode.trim().toUpperCase();
    const row = await prisma.coupon.findUnique({ where: { code } });
    const now = new Date();
    if (!row || !row.isActive) throw new PricingError('This coupon code is not valid.');
    if (row.startsAt && row.startsAt > now) throw new PricingError('This coupon is not active yet.');
    if (row.expiresAt && row.expiresAt < now) throw new PricingError('This coupon has expired.');
    if (row.maxUses !== null && row.usedCount >= row.maxUses) throw new PricingError('This coupon has reached its usage limit.');
    if (params.userId) {
      const used = await prisma.order.count({ where: { userId: params.userId, couponId: row.id } });
      if (used >= row.perUserLimit) throw new PricingError('You have already used this coupon.');
    }
    coupon = couponToPricing(row);
  }

  const pricingProduct = resolveProductForPricing(product);
  const quote = calculateQuote({
    product: pricingProduct,
    configurationId: params.configurationId,
    addonIds: params.addonIds,
    billingCycle: params.billingCycle,
    currency: params.currency,
    rate: rates.rates[params.currency],
    taxPercent,
    coupon,
    wholesaleDiscountPercent: params.wholesaleDiscountPercent,
    tier,
  });
  return {
    quote,
    productName: product.name,
    locationOptions: Array.isArray(product.locations) ? (product.locations as string[]) : [],
    osOptions: Array.isArray(product.operatingSystems) ? (product.operatingSystems as string[]) : [],
    appliedCoupon: coupon,
  };
}

/**
 * Creates an order + invoice atomically. Prices are never trusted from the client.
 * Coupon usage is incremented with a conditional UPDATE to prevent overuse under concurrency.
 */
export async function createOrder(params: CreateOrderParams) {
  const user = await prisma.user.findUnique({ where: { id: params.userId } });
  if (!user) throw new PricingError('Account not found.');
  if (user.status !== 'ACTIVE') throw new PricingError(user.status === 'BANNED' ? 'This account is banned and cannot place orders.' : 'This account is not active. Contact support for help.');
  if ((params.requireEmailVerified ?? true) && !user.emailVerifiedAt) {
    throw new PricingError('Verify your email address before placing an order.');
  }
  if (params.idempotencyKey) {
    const existing = await prisma.order.findUnique({
      where: { idempotencyKey: params.idempotencyKey },
      include: { items: true, invoice: true, payments: true },
    });
    if (existing) {
      if (existing.userId !== params.userId) throw new PricingError('Invalid idempotency key.');
      return existing;
    }
  }

  const taxPercent = await getTaxPercent();
  const rate = await getEffectiveRates();
  const tierCtx = await getTierEligibilityContext(user.id);
  if (params.resellerId) tierCtx.isReseller = true;
  const tier = await resolveSelectedTier(params.tierId, tierCtx);

  const created = await prisma.$transaction(async (tx) => {
    const product = await tx.product.findFirst({
      where: { slug: params.productSlug, isActive: true },
      include: {
        configurations: { orderBy: { sortOrder: 'asc' } },
        addons: { where: { isActive: true }, orderBy: { sortOrder: 'asc' } },
      },
    });
    if (!product) throw new PricingError('This product is not available.');
    if (tier && isTierDisabledForProduct(product.disabledTiers, tier.id)) {
      throw new PricingError(`${tier.name} pricing is not available for this product.`);
    }
    if (product.stock !== null && product.stock <= 0) throw new PricingError('This product is out of stock.');
    if (product.fulfillment === 'PTERODACTYL' && (!product.pterodactylPanelId || !product.eggId || product.pterodactylLocationId === null)) {
      throw new PricingError('Ordering for this game product is not open yet. Please contact support.');
    }
    if (!ALL_BILLING_CYCLE_CODES.includes(params.billingCycle)) throw new PricingError('Invalid billing cycle.');
    if (!(params.currency in rate.rates)) throw new PricingError('Unsupported currency.');

    const locations = Array.isArray(product.locations) ? (product.locations as string[]) : [];
    const osList = Array.isArray(product.operatingSystems) ? (product.operatingSystems as string[]) : [];
    const location = params.location?.trim() || locations[0] || null;
    const operatingSystem = params.operatingSystem?.trim() || osList[0] || null;
    if (locations.length > 0 && (!location || !locations.includes(location))) {
      throw new PricingError('Select a valid server location.');
    }
    if (osList.length > 0 && (!operatingSystem || !osList.includes(operatingSystem))) {
      throw new PricingError('Select a valid operating system or game type.');
    }

    let couponRow: Prisma.CouponGetPayload<object> | null = null;
    if (params.couponCode?.trim()) {
      const code = params.couponCode.trim().toUpperCase();
      couponRow = await tx.coupon.findUnique({ where: { code } });
      const now = new Date();
      if (!couponRow || !couponRow.isActive) throw new PricingError('This coupon code is not valid.');
      if (couponRow.startsAt && couponRow.startsAt > now) throw new PricingError('This coupon is not active yet.');
      if (couponRow.expiresAt && couponRow.expiresAt < now) throw new PricingError('This coupon has expired.');
      if (couponRow.maxUses !== null && couponRow.usedCount >= couponRow.maxUses) {
        throw new PricingError('This coupon has reached its usage limit.');
      }
      const usedByUser = await tx.order.count({ where: { userId: user.id, couponId: couponRow.id } });
      if (usedByUser >= couponRow.perUserLimit) throw new PricingError('You have already used this coupon.');
    }

    const pricingProduct = resolveProductForPricing(product);
    const quote = calculateQuote({
      product: pricingProduct,
      configurationId: params.configurationId,
      addonIds: params.addonIds,
      billingCycle: params.billingCycle,
      currency: params.currency,
      rate: rate.rates[params.currency],
      taxPercent,
      coupon: couponRow ? couponToPricing(couponRow) : null,
      wholesaleDiscountPercent: params.wholesaleDiscountPercent,
      tier,
    });

    if (couponRow) {
      const updated = await tx.$executeRaw`
        UPDATE "Coupon" SET "usedCount" = "usedCount" + 1
        WHERE id = ${couponRow.id} AND "isActive" = true
          AND ("maxUses" IS NULL OR "usedCount" < "maxUses")`;
      if (updated !== 1) throw new PricingError('This coupon has reached its usage limit.');
    }

    const orderNumber = generateOrderNumber();
    const dueAt = new Date(Date.now() + 24 * 60 * 60 * 1000);
    const lineItems = quote.lines.map((line) => ({
      label: line.label,
      detail: line.detail ?? null,
      baseUsd: line.baseUsd,
      amount: line.amount,
    }));

    const order = await tx.order.create({
      data: {
        orderNumber,
        userId: user.id,
        resellerId: params.resellerId ?? null,
        status: 'PENDING_PAYMENT',
        currency: quote.currency,
        subtotal: quote.subtotal,
        discount: quote.discount,
        tax: quote.tax,
        total: quote.total,
        baseSubtotalUsd: quote.baseSubtotalUsd,
        baseDiscountUsd: quote.baseDiscountUsd,
        baseTaxUsd: quote.baseTaxUsd,
        baseTotalUsd: quote.baseTotalUsd,
        exchangeRate: quote.rate,
        couponId: couponRow?.id ?? null,
        couponCode: quote.couponCode,
        customerEmail: params.customerEmail ?? (params.resellerId ? null : user.email),
        customerName: params.customerName ?? (params.resellerId ? null : user.name),
        notes: params.notes ?? null,
        ipAddress: params.ip ?? null,
        idempotencyKey: params.idempotencyKey ?? null,
        items: {
          create: [
            {
              productId: product.id,
              productName: product.name,
              productSlug: product.slug,
              category: product.category,
              fulfillment: product.fulfillment,
              configuration: {
                ...quote,
                location,
                operatingSystem,
                gameVersion: params.gameVersion ?? null,
              } as unknown as object,
              addons: quote.addonNames as unknown as object,
              billingCycle: params.billingCycle,
              quantity: 1,
              baseMonthlyUsd: quote.baseMonthlyUsd,
              basePriceUsd: quote.baseSubtotalUsd,
              price: quote.total,
              currency: params.currency,
              metadata: {
                supplierId: product.supplierId,
                pterodactylPanelId: product.pterodactylPanelId,
                pterodactylLocationId: product.pterodactylLocationId,
                eggId: product.eggId,
              } as unknown as object,
            },
          ],
        },
        invoice: {
          create: {
            invoiceNumber: generateInvoiceNumber(),
            userId: user.id,
            status: 'OPEN',
            currency: quote.currency,
            subtotal: quote.subtotal,
            discount: quote.discount,
            tax: quote.tax,
            total: quote.total,
            exchangeRate: quote.rate,
            baseTotalUsd: quote.baseTotalUsd,
            lineItems: lineItems as unknown as object,
            dueAt,
            notes: `Order ${orderNumber}`,
          },
        },
      },
      include: { items: true, invoice: true, payments: true },
    });

    if (product.stock !== null) {
      await tx.product.update({ where: { id: product.id }, data: { stock: { decrement: 1 } } });
    }
    return order;
  });

  await audit({
    userId: user.id,
    action: 'order.created',
    entity: 'Order',
    entityId: created.id,
    metadata: { orderNumber: created.orderNumber, total: Number(created.total), currency: created.currency },
    ip: params.ip,
  });
  const orderLink = created.invoice ? `/dashboard/invoices/${created.invoice.id}` : '/dashboard/orders';
  await notify(user.id, {
    title: 'Order created',
    body: `Order ${created.orderNumber} for ${created.items[0]?.productName ?? 'your service'} was created. Complete payment to start provisioning.`,
    type: 'INFO',
    kind: 'ORDER_CREATED',
    dedupeKey: `order-created:${created.id}`,
    link: '/dashboard/orders',
  }).catch(() => null);
  if (created.invoice) {
    await notify(user.id, {
      title: 'Invoice created',
      body: `Invoice ${created.invoice.invoiceNumber} for ${Number(created.invoice.total).toFixed(2)} ${created.invoice.currency} is ready. Open it to see payment instructions.`,
      type: 'INFO',
      kind: 'INVOICE_CREATED',
      dedupeKey: `invoice-created:${created.invoice.id}`,
      link: orderLink,
    }).catch(() => null);
  }
  if (!params.resellerId && user.email) {
    await enqueueEmail({
      to: user.email,
      content: orderConfirmationEmail({
        name: user.name,
        orderNumber: created.orderNumber,
        total: `${Number(created.total).toFixed(2)} ${created.currency}`,
        product: created.items[0]?.productName ?? 'Swappy service',
      }),
      idempotencyKey: `order-created:${created.id}`,
    });
  }
  return created;
}

/** Creates a wallet top-up order. It is settled as wallet credit instead of a hosting service. */
export async function createWalletTopupOrder(params: {
  userId: string;
  amountUsd: number;
  currency: CurrencyCode;
  idempotencyKey?: string | null;
}) {
  const user = await prisma.user.findUnique({ where: { id: params.userId } });
  if (!user) throw new PricingError('Account not found.');
  if (user.status !== 'ACTIVE') throw new PricingError(user.status === 'BANNED' ? 'This account is banned and cannot place orders.' : 'This account is not active. Contact support for help.');
  const amountUsd = Math.round(params.amountUsd * 100) / 100;
  if (!Number.isFinite(amountUsd) || amountUsd < 1 || amountUsd > 100000) throw new PricingError('Top-up amount must be between $1 and $100,000.');
  if (params.idempotencyKey) {
    const existing = await prisma.order.findUnique({
      where: { idempotencyKey: params.idempotencyKey },
      include: { items: true, invoice: true, payments: true },
    });
    if (existing) {
      if (existing.userId !== user.id) throw new PricingError('Invalid idempotency key.');
      return existing;
    }
  }
  const rates = await getEffectiveRates();
  const rateValue = rates.rates[params.currency];
  if (!rateValue) throw new PricingError('Unsupported currency.');
  const subtotal = Math.round(amountUsd * rateValue * 100) / 100;
  const orderNumber = generateOrderNumber();
  return prisma.order.create({
    data: {
      orderNumber,
      userId: user.id,
      status: 'PENDING_PAYMENT',
      currency: params.currency,
      subtotal,
      discount: 0,
      tax: 0,
      total: subtotal,
      baseSubtotalUsd: amountUsd,
      baseDiscountUsd: 0,
      baseTaxUsd: 0,
      baseTotalUsd: amountUsd,
      exchangeRate: rateValue,
      customerEmail: user.email,
      customerName: user.name,
      idempotencyKey: params.idempotencyKey ?? null,
      notes: 'Wallet top-up',
      items: {
        create: [
          {
            productName: 'Swappy Wallet top-up',
            productSlug: 'wallet-topup',
            category: 'CUSTOM',
            fulfillment: 'MANUAL',
            configuration: { topup: true } as object,
            addons: [] as object,
            billingCycle: 'MONTHLY',
            quantity: 1,
            baseMonthlyUsd: amountUsd,
            basePriceUsd: amountUsd,
            price: subtotal,
            currency: params.currency,
          },
        ],
      },
      invoice: {
        create: {
          invoiceNumber: generateInvoiceNumber(),
          userId: user.id,
          status: 'OPEN',
          currency: params.currency,
          subtotal,
          discount: 0,
          tax: 0,
          total: subtotal,
          exchangeRate: rateValue,
          baseTotalUsd: amountUsd,
          lineItems: [{ label: 'Wallet top-up', baseUsd: amountUsd, amount: subtotal }] as unknown as object,
          dueAt: new Date(Date.now() + 24 * 60 * 60 * 1000),
          notes: `Order ${orderNumber}`,
        },
      },
    },
    include: { items: true, invoice: true, payments: true },
  });
}

export type SettleResult = {
  alreadyProcessed: boolean;
  orderId: string;
  status: OrderStatus;
  walletTopup?: boolean;
  serviceIds?: string[];
  paymentId?: string;
};

export class OrderPaymentError extends Error {
  status: number;
  constructor(message: string, status = 400) {
    super(message);
    this.name = 'OrderPaymentError';
    this.status = status;
  }
}

/** Returns the order only when it belongs to the given user (customer isolation). */
export async function getOwnedOrder(orderId: string, userId: string) {
  return prisma.order.findFirst({ where: { id: orderId, userId }, select: { id: true, userId: true, status: true } });
}

/**
 * Marks a verified payment as successful and moves the order to PAID atomically.
 * The order row is locked FOR UPDATE, so duplicate webhooks can never double-provision or double-credit.
 * For wallet payments the balance is checked and debited inside the same transaction.
 */
export async function settleOrder(
  orderId: string,
  input: {
    gateway: string;
    paymentId?: string | null;
    providerPaymentId?: string | null;
    providerOrderId?: string | null;
    txHash?: string | null;
    raw?: unknown;
    walletDebitUserId?: string | null;
  }
): Promise<SettleResult> {
  const result = await prisma.$transaction(async (tx) => {
    await tx.$queryRaw`SELECT id FROM "Order" WHERE id = ${orderId} FOR UPDATE`;
    const order = await tx.order.findUnique({
      where: { id: orderId },
      include: { items: true, invoice: true, user: true },
    });
    if (!order) throw new OrderPaymentError('Order not found.', 404);
    if (order.status !== 'PENDING_PAYMENT' && order.status !== 'FAILED') {
      return { alreadyProcessed: true, orderId: order.id, status: order.status } as SettleResult;
    }
    const now = new Date();
    let paymentId = input.paymentId ?? null;

    if (input.walletDebitUserId) {
      if (input.walletDebitUserId !== order.userId) throw new OrderPaymentError('Invalid wallet.', 403);
      const amountMinor = usdToMinor(order.baseTotalUsd);
      try {
        await postWalletMovement({
          userId: order.userId,
          amountMinor,
          direction: 'DEBIT',
          type: 'DEBIT',
          description: order.items.some((i) => i.productSlug === 'wallet-topup')
            ? `Wallet top-up order ${order.orderNumber}`
            : `Order ${order.orderNumber}`,
          txRef: `order:${order.id}`,
          counterAccount: 'ORDER_REVENUE',
          reference: order.orderNumber,
          metadata: { orderId: order.id, orderNumber: order.orderNumber },
          db: tx,
        });
      } catch (error) {
        if (error instanceof WalletError) {
          throw new OrderPaymentError(error.status === 402 ? 'Insufficient wallet balance. Top up your wallet or choose another payment method.' : error.message, error.status === 402 ? 400 : error.status);
        }
        throw error;
      }
      const walletPayment = await tx.payment.upsert({
        where: { idempotencyKey: `wallet:${order.id}` },
        create: {
          userId: order.userId,
          orderId: order.id,
          invoiceId: order.invoice?.id ?? null,
          gateway: 'wallet',
          method: 'wallet',
          status: 'PENDING',
          currency: order.currency,
          amount: order.total,
          baseCurrencyAmount: order.baseTotalUsd,
          exchangeRate: order.exchangeRate,
          settlementCurrency: 'USD',
          settlementAmount: order.baseTotalUsd,
          settlementExchangeRate: 1,
          idempotencyKey: `wallet:${order.id}`,
        },
        update: {},
      });
      paymentId = walletPayment.id;
    }
    if (paymentId) {
      await tx.payment.update({
        where: { id: paymentId },
        data: {
          status: 'SUCCESS',
          verifiedAt: now,
          failureReason: null,
          ...(input.providerPaymentId ? { providerPaymentId: input.providerPaymentId } : {}),
          ...(input.providerOrderId ? { providerOrderId: input.providerOrderId } : {}),
          ...(input.txHash ? { txHash: input.txHash } : {}),
          ...(input.raw !== undefined ? { rawResponse: JSON.parse(JSON.stringify(input.raw)) as object } : {}),
        },
      });
    }
    await tx.order.update({ where: { id: order.id }, data: { status: 'PAID', paidAt: now, provisioningError: null } });
    if (order.invoice) {
      await tx.invoice.update({ where: { id: order.invoice.id }, data: { status: 'PAID', paidAt: now } });
    }

    // Wallet top-up orders credit the wallet through the double-entry ledger and stop here.
    if (order.items.some((item) => item.productSlug === 'wallet-topup')) {
      const amount = Number(order.baseTotalUsd);
      await postWalletMovement({
        userId: order.userId,
        amountMinor: usdToMinor(order.baseTotalUsd),
        direction: 'CREDIT',
        type: 'DEPOSIT',
        description: `Wallet top-up · ${order.orderNumber}`,
        txRef: `topup:${order.id}`,
        counterAccount: 'GATEWAY_CLEARING',
        reference: order.orderNumber,
        metadata: { orderId: order.id, gateway: input.gateway },
        db: tx,
      });
      await notify(
        order.userId,
        {
          title: 'Wallet topped up',
          body: `${amount.toFixed(2)} USD was added to your wallet for order ${order.orderNumber}.`,
          type: 'SUCCESS',
          kind: 'WALLET_CREDITED',
          dedupeKey: `wallet-credit:topup:${order.id}`,
          link: '/dashboard/wallet',
        },
        tx
      );
      return { alreadyProcessed: false, orderId: order.id, status: 'PAID', walletTopup: true, paymentId: paymentId ?? undefined } as SettleResult;
    }

    const serviceIds: string[] = [];
    for (const item of order.items) {
      const config = (item.configuration ?? {}) as Record<string, unknown>;
      const metadata = (item.metadata ?? {}) as Record<string, unknown>;
      const service = await tx.hostingService.create({
        data: {
          userId: order.userId,
          productId: item.productId,
          orderId: order.id,
          resellerId: order.resellerId,
          customerEmail: order.customerEmail,
          name: item.productName,
          type: item.category,
          status: 'PENDING',
          supplierId: (metadata.supplierId as string | null) ?? null,
          pterodactylPanelId: (metadata.pterodactylPanelId as string | null) ?? null,
          location: (config.location as string | null) ?? null,
          operatingSystem: (config.operatingSystem as string | null) ?? null,
          cpuCores: Number(config.cpuCores ?? 0),
          memoryMb: Number(config.memoryMb ?? 0),
          diskMb: Number(config.diskMb ?? 0),
          bandwidthTb: Number(config.bandwidthTb ?? 0),
          billingCycle: item.billingCycle,
          price: item.price,
          currency: item.currency,
          configuration: { ...config, itemId: item.id, fulfillment: item.fulfillment } as object,
          invoiceId: order.invoice?.id ?? null,
          nextDueAt: null,
        },
      });
      serviceIds.push(service.id);
    }

    // Affiliate commission: only on first settlement, credited to the affiliate balance.
    if (!order.resellerId) {
      const referral = await tx.referral.findUnique({
        where: { referredUserId: order.userId },
        include: { affiliate: true },
      });
      if (referral && referral.affiliate.status === 'ACTIVE') {
        const amountUsd = Math.round(Number(order.baseTotalUsd) * (Number(referral.affiliate.commissionPercent) / 100) * 100) / 100;
        if (amountUsd > 0) {
          await tx.commission.create({
            data: { affiliateId: referral.affiliate.id, orderId: order.id, amountUsd, status: 'APPROVED' },
          });
          await tx.affiliate.update({
            where: { id: referral.affiliate.id },
            data: { balanceUsd: { increment: amountUsd } },
          });
        }
      }
    }

    await tx.backgroundJob.create({ data: { type: 'PROVISION_ORDER', payload: { orderId: order.id } as object } });
    await notify(
      order.userId,
      {
        title: 'Payment received',
        body: `We received payment for order ${order.orderNumber}. Your service is now being provisioned.`,
        type: 'SUCCESS',
        kind: 'PAYMENT_RECEIVED',
        dedupeKey: `payment-received:${order.id}`,
        link: '/dashboard/services',
      },
      tx
    );
    return { alreadyProcessed: false, orderId: order.id, status: 'PAID', serviceIds, paymentId: paymentId ?? undefined } as SettleResult;
  });
  if (!result.alreadyProcessed) {
    await audit({
      userId: null,
      action: 'order.paid',
      entity: 'Order',
      entityId: orderId,
      metadata: { gateway: input.gateway, paymentId: input.paymentId ?? null },
    });
    const emailOrder = await prisma.order.findUnique({
      where: { id: orderId },
      select: { orderNumber: true, total: true, currency: true, baseTotalUsd: true, userId: true, user: { select: { email: true, name: true } } },
    });
    if (emailOrder?.user.email) {
      if (result.walletTopup) {
        const wallet = await prisma.wallet.findUnique({ where: { userId: emailOrder.userId }, select: { balanceUsd: true } });
        await enqueueEmail({
          to: emailOrder.user.email,
          content: walletEmail({
            name: emailOrder.user.name,
            direction: 'credit',
            amount: `$${Number(emailOrder.baseTotalUsd).toFixed(2)} USD`,
            description: `Wallet top-up · ${emailOrder.orderNumber}`,
            balance: `$${Number(wallet?.balanceUsd ?? 0).toFixed(2)} USD`,
          }),
          idempotencyKey: `wallet-topup:${orderId}`,
        });
      } else {
        await enqueueEmail({
          to: emailOrder.user.email,
          content: paymentConfirmationEmail({
            name: emailOrder.user.name,
            orderNumber: emailOrder.orderNumber,
            amount: `${Number(emailOrder.total).toFixed(2)} ${emailOrder.currency}`,
            method: input.gateway,
          }),
          idempotencyKey: `payment-confirmed:${orderId}`,
        });
      }
    }
  }
  return result;
}
