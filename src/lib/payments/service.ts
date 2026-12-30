import 'server-only';
import crypto from 'node:crypto';
import type { Currency, Payment } from '@prisma/client';
import { prisma } from '../prisma';
import type { AuthUser } from '../auth';
import { getEffectiveRates } from '../currency';
import { getFamGatewayConfig, getNowPaymentsConfig } from '../settings';
import { roundMoney } from '../format';
import { audit, logApi } from '../http';
import { notify } from '../notifications';
import { OrderPaymentError, settleOrder } from '../orders';
import { paymentProviders } from './providers';
import { createFamOrder, verifyFamOrder, FamGatewayError } from './famgateway';
import { createNowInvoice, getNowPayment, NowPaymentsError } from './nowpayments';
import { mapCryptoStatus, normaliseProviderStatus } from './crypto-status';
import { CUSTOMER_MAINTENANCE_MESSAGE, getGatewayMaintenance, type MaintenanceGateway } from './maintenance';

export class PaymentError extends Error {
  status: number;
  constructor(message: string, status = 400) {
    super(message);
    this.name = 'PaymentError';
    this.status = status;
  }
}

export interface PaymentInstructions {
  paymentId: string;
  orderId: string;
  orderNumber: string;
  invoiceId: string | null;
  invoiceNumber: string | null;
  gateway: string;
  status: string;
  currency: Currency;
  amount: number;
  baseCurrencyAmount: number;
  settlementCurrency: Currency;
  settlementAmount: number;
  settlementExchangeRate: number;
  /** When the effective exchange rate used for settlement was last synced (null for USD settlement). */
  settlementRateFetchedAt: string | null;
  checkoutUrl: string | null;
  qrUrl: string | null;
  upiIntent: string | null;
  /** Real provider-supplied payment address or UPI ID. Never generated locally. */
  paymentAddress: string | null;
  /** Real network or chain name from the provider response when one exists. */
  network: string | null;
  expiresAt: string | null;
  orderStatus: string;
  alreadyPaid?: boolean;
}

function appUrl(): string {
  return (process.env.APP_URL || 'http://localhost:3000').replace(/\/+$/, '');
}

function firstString(raw: unknown, keys: string[]): string | null {
  if (!raw || typeof raw !== 'object') return null;
  const row = raw as Record<string, unknown>;
  for (const key of keys) {
    const value = row[key];
    if (typeof value === 'string' && value.trim()) return value.trim();
  }
  for (const value of Object.values(row)) {
    if (value && typeof value === 'object') {
      const nested = firstString(value, keys);
      if (nested) return nested;
    }
  }
  return null;
}

function toInstructions(
  payment: Payment,
  order: { id: string; orderNumber: string; status: string },
  rateFetchedAt: string | null = null,
  invoiceNumber: string | null = null
): PaymentInstructions {
  return {
    paymentId: payment.id,
    orderId: order.id,
    orderNumber: order.orderNumber,
    invoiceId: payment.invoiceId ?? null,
    invoiceNumber,
    gateway: payment.gateway,
    status: payment.status,
    currency: payment.currency,
    amount: Number(payment.amount),
    baseCurrencyAmount: Number(payment.baseCurrencyAmount),
    settlementCurrency: payment.settlementCurrency,
    settlementAmount: Number(payment.settlementAmount),
    settlementExchangeRate: Number(payment.settlementExchangeRate),
    settlementRateFetchedAt: rateFetchedAt,
    checkoutUrl: payment.providerCheckoutUrl,
    qrUrl: payment.qrUrl,
    upiIntent: payment.upiIntent,
    paymentAddress: firstString(payment.rawResponse, ['upi_id', 'pay_address', 'payment_address', 'address']),
    network: firstString(payment.rawResponse, ['pay_currency', 'network', 'chain']),
    expiresAt: payment.expiresAt?.toISOString() ?? null,
    orderStatus: order.status,
  };
}

function parseFamExpiry(value: string | undefined): Date {
  // FamGateway returns IST timestamps like "01-10-2026 17:20:00".
  if (value) {
    const match = value.match(/^(\d{2})-(\d{2})-(\d{4})[ T](\d{2}):(\d{2})(?::(\d{2}))?$/);
    if (match) {
      const [, dd, mm, yyyy, hh, mi, ss] = match;
      const utcMillis = Date.UTC(Number(yyyy), Number(mm) - 1, Number(dd), Number(hh), Number(mi), Number(ss ?? '0')) - 5.5 * 3600 * 1000;
      return new Date(utcMillis);
    }
  }
  return new Date(Date.now() + 10 * 60 * 1000);
}

/**
 * Starts (or resumes) a payment attempt for an order.
 * Settlement currency is explicit: FamGateway settles in INR, NOWPayments invoices settle in USD.
 * The order's display currency never changes silently.
 */
export async function startPayment(
  user: Pick<AuthUser, 'id' | 'name' | 'email' | 'phone'>,
  orderId: string,
  gateway: string,
  options: { idempotencyKey?: string | null } = {}
): Promise<PaymentInstructions> {
  const order = await prisma.order.findUnique({
    where: { id: orderId },
    include: { items: true, payments: true, invoice: true },
  });
  if (!order || order.userId !== user.id) throw new PaymentError('Order not found.', 404);
  if (order.status === 'ACTIVE' || order.status === 'PAID' || order.status === 'PROVISIONING') {
    const lastPayment = order.payments.find((p) => p.status === 'SUCCESS') ?? order.payments[order.payments.length - 1];
    if (!lastPayment) throw new PaymentError('This order is already paid.', 409);
    return { ...toInstructions(lastPayment, order, null, order.invoice?.invoiceNumber ?? null), alreadyPaid: true };
  }
  if (order.status !== 'PENDING_PAYMENT' && order.status !== 'FAILED') {
    throw new PaymentError(`This order cannot be paid while its status is ${order.status}.`, 409);
  }
  if (gateway === 'wallet') {
    const res = await settleOrder(order.id, { gateway: 'wallet', walletDebitUserId: user.id });
    const payment = await prisma.payment.findUnique({ where: { idempotencyKey: `wallet:${order.id}` } });
    const refreshed = await prisma.order.findUnique({ where: { id: order.id } });
    if (!payment || !refreshed) throw new PaymentError('Wallet payment could not be completed.', 500);
    return { ...toInstructions(payment, refreshed, null, order.invoice?.invoiceNumber ?? null), alreadyPaid: res.alreadyProcessed };
  }

  // Maintenance is enforced on the server for every new gateway attempt. Existing invoices and confirmed payments stay intact.
  if (gateway === 'famgateway' || gateway === 'nowpayments') {
    const maintenance = await getGatewayMaintenance(gateway as MaintenanceGateway);
    if (maintenance.disabled) throw new PaymentError(CUSTOMER_MAINTENANCE_MESSAGE[gateway as MaintenanceGateway], 503);
  }

  // Idempotent payment start: a repeated Idempotency-Key returns the original payment instead of creating another provider order.
  if (options.idempotencyKey) {
    const existingByKey = await prisma.payment.findUnique({ where: { idempotencyKey: options.idempotencyKey } });
    if (existingByKey) {
      if (existingByKey.userId !== user.id || existingByKey.orderId !== order.id) throw new PaymentError('Invalid idempotency key.', 409);
      return toInstructions(existingByKey, order, null, order.invoice?.invoiceNumber ?? null);
    }
  }

  const existingPending = order.payments.find(
    (p) => p.gateway === gateway && p.status === 'PENDING' && p.expiresAt && p.expiresAt > new Date() && p.providerCheckoutUrl
  );
  if (existingPending) return toInstructions(existingPending, order, null, order.invoice?.invoiceNumber ?? null);
  for (const stale of order.payments.filter((p) => p.gateway === gateway && p.status === 'PENDING' && p.expiresAt && p.expiresAt <= new Date())) {
    await prisma.payment.update({ where: { id: stale.id }, data: { status: 'EXPIRED', failureReason: 'Checkout session expired.' } });
  }

  if (gateway === 'famgateway') {
    const config = await getFamGatewayConfig();
    if (!config.enabled || !config.apiKey) {
      throw new PaymentError('FamGateway is not enabled. Configure the API key in Admin → Payment Gateways.', 503);
    }
    const { rates: settlementRates, fetchedAt: ratesFetchedAt } = await getEffectiveRates();
    const inrRate = settlementRates.INR;
    if (!Number.isFinite(inrRate) || inrRate <= 0) {
      throw new PaymentError('The INR exchange rate is not available right now. Please try again later.', 503);
    }
    const settlementAmount = roundMoney(Number(order.baseTotalUsd) * inrRate);
    let providerOrder;
    try {
      providerOrder = await createFamOrder({
        apiKey: config.apiKey,
        amountInr: settlementAmount,
        customerName: user.name,
        customerEmail: user.email,
        customerPhone: user.phone ?? undefined,
        redirectUrl: `${appUrl()}/checkout/success?order=${order.id}`,
        webhookUrl: `${appUrl()}/api/webhooks/famgateway`,
      });
    } catch (error) {
      const message = error instanceof FamGatewayError ? error.message : 'Could not create the FamGateway order.';
      throw new PaymentError(message, error instanceof FamGatewayError && error.status ? 502 : 502);
    }
    const existingProvider = await prisma.payment.findUnique({
      where: { gateway_providerOrderId: { gateway: 'famgateway', providerOrderId: providerOrder.order_id } },
    });
    if (existingProvider) {
      const freshOrder = await prisma.order.findUniqueOrThrow({ where: { id: order.id } });
      return toInstructions(existingProvider, freshOrder, null, order.invoice?.invoiceNumber ?? null);
    }
    const payment = await prisma.payment.create({
      data: {
        userId: user.id,
        orderId: order.id,
        invoiceId: order.invoice?.id ?? null,
        gateway: 'famgateway',
        method: 'upi',
        status: 'PENDING',
        currency: order.currency,
        amount: order.total,
        baseCurrencyAmount: order.baseTotalUsd,
        exchangeRate: order.exchangeRate,
        settlementCurrency: 'INR',
        settlementAmount,
        settlementExchangeRate: inrRate,
        providerOrderId: providerOrder.order_id,
        providerCheckoutUrl: providerOrder.checkout_url ?? null,
        qrUrl: providerOrder.qr_url ?? null,
        upiIntent: providerOrder.upi_intent ?? null,
        rawResponse: JSON.parse(JSON.stringify(providerOrder)) as object,
        expiresAt: parseFamExpiry(providerOrder.expires_at_ist),
        idempotencyKey: options.idempotencyKey ?? null,
      },
    }).catch(async (error) => {
      if (options.idempotencyKey && error && typeof error === 'object' && 'code' in error && (error as { code?: string }).code === 'P2002') {
        const existing = await prisma.payment.findUnique({ where: { idempotencyKey: options.idempotencyKey } });
        if (existing) return existing;
      }
      throw error;
    });
    await audit({
      userId: user.id,
      action: 'payment.started',
      entity: 'Order',
      entityId: order.id,
      metadata: { gateway: 'famgateway', providerOrderId: providerOrder.order_id, settlementAmount, settlementCurrency: 'INR' },
    });
    return toInstructions(payment, order, ratesFetchedAt, order.invoice?.invoiceNumber ?? null);
  }

  if (gateway === 'nowpayments') {
    const config = await getNowPaymentsConfig();
    if (!config.enabled || !config.apiKey || !config.ipnSecret) {
      throw new PaymentError('Cryptocurrency payments are not enabled. Configure NOWPayments in Admin → Cryptocurrency.', 503);
    }
    let invoice;
    try {
      invoice = await createNowInvoice(config.apiKey, {
        priceAmountUsd: Number(order.baseTotalUsd),
        orderId: order.orderNumber,
        description: `Swappy order ${order.orderNumber}`,
        ipnCallbackUrl: `${appUrl()}/api/webhooks/nowpayments`,
        successUrl: `${appUrl()}/checkout/success?order=${order.id}`,
        cancelUrl: `${appUrl()}/checkout?product=${encodeURIComponent(order.items[0]?.productSlug ?? '')}&cancelled=1`,
      });
    } catch (error) {
      const message = error instanceof NowPaymentsError ? error.message : 'Could not create the NOWPayments invoice.';
      throw new PaymentError(message, 502);
    }
    const providerOrderId = String(invoice.id);
    const existingProvider = await prisma.payment.findUnique({
      where: { gateway_providerOrderId: { gateway: 'nowpayments', providerOrderId } },
    });
    if (existingProvider) {
      const freshOrder = await prisma.order.findUniqueOrThrow({ where: { id: order.id } });
      return toInstructions(existingProvider, freshOrder, null, order.invoice?.invoiceNumber ?? null);
    }
    const payment = await prisma.payment.create({
      data: {
        userId: user.id,
        orderId: order.id,
        invoiceId: order.invoice?.id ?? null,
        gateway: 'nowpayments',
        method: 'crypto',
        status: 'PENDING',
        currency: order.currency,
        amount: order.total,
        baseCurrencyAmount: order.baseTotalUsd,
        exchangeRate: order.exchangeRate,
        // Crypto invoices are always denominated in USD; the UI shows this before confirmation.
        settlementCurrency: 'USD',
        settlementAmount: order.baseTotalUsd,
        settlementExchangeRate: 1,
        providerOrderId,
        providerCheckoutUrl: invoice.invoice_url,
        rawResponse: JSON.parse(JSON.stringify(invoice)) as object,
        expiresAt: invoice.valid_till ? new Date(invoice.valid_till) : new Date(Date.now() + 60 * 60 * 1000),
        idempotencyKey: options.idempotencyKey ?? null,
      },
    }).catch(async (error) => {
      if (options.idempotencyKey && error && typeof error === 'object' && 'code' in error && (error as { code?: string }).code === 'P2002') {
        const existing = await prisma.payment.findUnique({ where: { idempotencyKey: options.idempotencyKey } });
        if (existing) return existing;
      }
      throw error;
    });
    await audit({
      userId: user.id,
      action: 'payment.started',
      entity: 'Order',
      entityId: order.id,
      metadata: { gateway: 'nowpayments', invoiceId: providerOrderId, settlementAmount: Number(order.baseTotalUsd), settlementCurrency: 'USD' },
    });
    return toInstructions(payment, order, null, order.invoice?.invoiceNumber ?? null);
  }

  if (!paymentProviders.some((provider) => provider.code === gateway)) {
    throw new PaymentError('Unsupported payment method.', 400);
  }
  throw new PaymentError('Unsupported payment method.', 400);
}

/**
 * Server-to-server reconciliation for FamGateway. Called by status polling after the checkout redirect
 * and by the webhook. The API key is only ever used on the server.
 */
export async function reconcileFamPayments(orderId: string): Promise<{ checked: number; settled: boolean; orderStatus: string | null }> {
  const config = await getFamGatewayConfig();
  const order = await prisma.order.findUnique({
    where: { id: orderId },
    include: { payments: { where: { gateway: 'famgateway', status: { in: ['PENDING', 'UNDERPAID'] } } } },
  });
  if (!order) return { checked: 0, settled: false, orderStatus: null };
  if (!config.apiKey) return { checked: 0, settled: false, orderStatus: order.status };
  let checked = 0;
  let settled = false;
  for (const payment of order.payments) {
    if (!payment.providerOrderId) continue;
    checked += 1;
    try {
      const verification = await verifyFamOrder(config.apiKey, payment.providerOrderId);
      const paidEnough = verification.amount === null || verification.amount + 0.01 >= Number(payment.settlementAmount);
      const eventId = `verify:${payment.providerOrderId}:${verification.utr ?? verification.transactionId ?? verification.status}`;
      await prisma.paymentGatewayTransaction.upsert({
        where: { gateway_eventId: { gateway: 'famgateway', eventId } },
        create: {
          paymentId: payment.id,
          gateway: 'famgateway',
          eventId,
          reference: verification.utr ?? verification.transactionId,
          type: 'verify-order',
          status: verification.status || 'unknown',
          amount: verification.payableAmount,
          currency: 'INR',
          signatureValid: true,
          payload: JSON.parse(JSON.stringify(verification.raw)) as object,
        },
        update: { status: verification.status || 'unknown' },
      });
      if (verification.paid && paidEnough) {
        const result = await settleOrder(order.id, {
          gateway: 'famgateway',
          paymentId: payment.id,
          providerPaymentId: verification.utr ?? verification.transactionId ?? undefined,
          raw: verification.raw,
        });
        settled = !result.alreadyProcessed || result.status !== 'PENDING_PAYMENT';
        if (settled) break;
      } else if (verification.paid && !paidEnough) {
        await prisma.payment.update({
          where: { id: payment.id },
          data: { status: 'UNDERPAID', failureReason: 'Amount received is lower than the order amount.' },
        });
        await notify(payment.userId, {
          title: 'Payment partially paid',
          body: `We received less than the expected amount for order ${order.orderNumber}. Our billing team will contact you.`,
          type: 'WARNING',
          kind: 'PAYMENT_PENDING',
          dedupeKey: `payment-underpaid:${payment.id}`,
          link: '/dashboard/transactions',
        });
      } else if (['failed', 'cancelled', 'canceled', 'expired'].includes(verification.status)) {
        const nextStatus = verification.status === 'failed' ? 'FAILED' : verification.status === 'expired' ? 'EXPIRED' : 'CANCELLED';
        await prisma.payment.update({
          where: { id: payment.id },
          data: {
            status: nextStatus,
            failureReason: `Payment status: ${verification.status}`,
          },
        });
        await notify(payment.userId, {
          title: nextStatus === 'EXPIRED' ? 'Payment expired' : 'Payment failed',
          body: `The payment attempt for order ${order.orderNumber} is ${nextStatus.toLowerCase()}. You can start a new payment from your invoice.`,
          type: 'ERROR',
          kind: 'PAYMENT_FAILED',
          dedupeKey: `payment-failed:${payment.id}:${nextStatus}`,
          link: '/dashboard/invoices',
        }).catch(() => null);
      } else if (payment.expiresAt && payment.expiresAt < new Date()) {
        await prisma.payment.update({ where: { id: payment.id }, data: { status: 'EXPIRED', failureReason: 'Checkout session expired.' } });
        await notify(payment.userId, {
          title: 'Payment expired',
          body: `The payment session for order ${order.orderNumber} expired. Start a new payment from your invoice.`,
          type: 'WARNING',
          kind: 'PAYMENT_FAILED',
          dedupeKey: `payment-failed:${payment.id}:EXPIRED`,
          link: '/dashboard/invoices',
        }).catch(() => null);
      }
    } catch (error) {
      await logApi({
        source: 'famgateway:reconcile',
        method: 'VERIFY',
        path: `/verify-order.php?order_id=${payment.providerOrderId}`,
        ok: false,
        reference: order.orderNumber,
        error: error instanceof Error ? error.message : 'Verification failed',
      });
    }
  }
  const fresh = await prisma.order.findUnique({ where: { id: order.id }, select: { status: true } });
  return { checked, settled, orderStatus: fresh?.status ?? null };
}

/** Creates a deterministic webhook event id from the raw body. */
export function webhookEventId(rawBody: string): string {
  return crypto.createHash('sha256').update(rawBody).digest('hex');
}

export { OrderPaymentError };

/**
 * Periodic payment reconciliation. Only server-side verified provider responses can settle payments.
 *  - FamGateway pending payments are verified through /verify-order.php.
 *  - Expired crypto invoices are marked EXPIRED without crediting anything.
 */
export async function reconcilePendingPayments(): Promise<{ famOrdersChecked: number; famSettled: number; cryptoChecked: number; cryptoSettled: number; expiredCrypto: number }> {
  const staleBefore = new Date(Date.now() - 2 * 86400000);
  const pendingFam = await prisma.payment.findMany({
    where: { gateway: 'famgateway', status: { in: ['PENDING', 'UNDERPAID'] }, createdAt: { gte: staleBefore } },
    select: { orderId: true },
    distinct: ['orderId'],
    take: 100,
  });
  let famSettled = 0;
  for (const row of pendingFam) {
    try {
      const result = await reconcileFamPayments(row.orderId);
      if (result.settled) famSettled += 1;
    } catch (error) {
      await logApi({ source: 'payments:reconcile', method: 'VERIFY', path: '/reconcile/famgateway', ok: false, reference: row.orderId, error: error instanceof Error ? error.message : 'Reconcile failed' });
    }
  }
  // Reconcile crypto payments that the provider has already linked to a payment id.
  // Only a finished payment with the expected USD amount can settle an order.
  let cryptoChecked = 0;
  let cryptoSettled = 0;
  const cryptoConfig = await getNowPaymentsConfig();
  if (cryptoConfig.apiKey) {
    const pendingCrypto = await prisma.payment.findMany({
      where: { gateway: 'nowpayments', status: 'PENDING', providerPaymentId: { not: null }, createdAt: { gte: staleBefore } },
      take: 50,
    });
    for (const payment of pendingCrypto) {
      if (!payment.providerPaymentId) continue;
      cryptoChecked += 1;
      try {
        const provider = await getNowPayment(cryptoConfig.apiKey, payment.providerPaymentId);
        const status = normaliseProviderStatus(provider.payment_status);
        const mapping = mapCryptoStatus(status);
        if (status === 'finished') {
          const priceAmount = Number(provider.price_amount);
          const priceCurrency = String(provider.price_currency ?? '').toUpperCase();
          const amountOk = Number.isFinite(priceAmount) && priceAmount + 0.01 >= Number(payment.settlementAmount);
          if (priceCurrency === 'USD' && amountOk) {
            await settleOrder(payment.orderId, {
              gateway: 'nowpayments',
              paymentId: payment.id,
              providerPaymentId: payment.providerPaymentId,
              txHash: typeof provider.outgoing_hash === 'string' ? provider.outgoing_hash : undefined,
              raw: provider,
            });
            cryptoSettled += 1;
          } else {
            await prisma.payment.updateMany({
              where: { id: payment.id, status: 'PENDING' },
              data: { status: 'UNDERPAID', failureReason: 'Provider reported an amount or currency mismatch.' },
            });
          }
        } else if (mapping.internal && mapping.internal !== 'PENDING') {
          await prisma.payment.updateMany({
            where: { id: payment.id, status: 'PENDING' },
            data: { status: mapping.internal, failureReason: `Provider status: ${mapping.label}` },
          });
        }
      } catch (error) {
        await logApi({ source: 'payments:reconcile', method: 'GET', path: '/reconcile/nowpayments', ok: false, reference: payment.providerPaymentId, error: error instanceof Error ? error.message : 'Crypto reconcile failed' });
      }
    }
  }
  const expiringCrypto = await prisma.payment.findMany({
    where: { gateway: 'nowpayments', status: 'PENDING', expiresAt: { lt: new Date() } },
    select: { id: true, userId: true, orderId: true },
  });
  const expired = await prisma.payment.updateMany({
    where: { gateway: 'nowpayments', status: 'PENDING', expiresAt: { lt: new Date() } },
    data: { status: 'EXPIRED', failureReason: 'Crypto invoice expired before payment was confirmed.' },
  });
  for (const row of expiringCrypto) {
    const rowOrder = await prisma.order.findUnique({ where: { id: row.orderId }, select: { orderNumber: true } });
    await notify(row.userId, {
      title: 'Payment expired',
      body: `The crypto payment for order ${rowOrder?.orderNumber ?? ''} expired before payment was confirmed. You can start a new attempt from your invoice.`,
      type: 'WARNING',
      kind: 'PAYMENT_FAILED',
      dedupeKey: `payment-failed:${row.id}:EXPIRED`,
      link: '/dashboard/invoices',
    }).catch(() => null);
  }
  return { famOrdersChecked: pendingFam.length, famSettled, cryptoChecked, cryptoSettled, expiredCrypto: expired.count };
}

/**
 * Retries signature-verified webhook failures by re-verifying the payment with the provider.
 * Stored webhook payloads are never trusted directly; FamGateway is re-checked server-to-server.
 */
export async function retryFailedWebhooks(): Promise<{ retried: number; recovered: number }> {
  const failed = await prisma.webhook.findMany({
    where: { provider: 'famgateway', status: 'FAILED', createdAt: { gte: new Date(Date.now() - 7 * 86400000) } },
    orderBy: { createdAt: 'asc' },
    take: 50,
  });
  let recovered = 0;
  for (const webhook of failed) {
    if (!webhook.reference) continue;
    const payment = await prisma.payment.findUnique({ where: { gateway_providerOrderId: { gateway: 'famgateway', providerOrderId: webhook.reference } } });
    if (!payment) continue;
    try {
      const result = await reconcileFamPayments(payment.orderId);
      if (result.orderStatus && !['PENDING_PAYMENT', 'FAILED'].includes(result.orderStatus)) {
        await prisma.webhook.update({ where: { id: webhook.id }, data: { status: 'PROCESSED', processedAt: new Date(), error: null } });
        recovered += 1;
      }
    } catch {
      /* keep FAILED for the next run */
    }
  }
  return { retried: failed.length, recovered };
}
