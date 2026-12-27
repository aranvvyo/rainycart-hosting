import 'server-only';
import { prisma } from '../prisma';
import { getNowPaymentsConfig } from '../settings';
import { notify } from '../notifications';
import { settleOrder } from '../orders';
import { verifyNowPaymentsSignature } from './nowpayments';
import { webhookEventId } from './service';
import { mapCryptoStatus, normaliseProviderStatus } from './crypto-status';

function asNumber(value: unknown): number | null {
  if (value === null || value === undefined || value === '') return null;
  const n = Number(value);
  return Number.isFinite(n) ? n : null;
}

function asString(value: unknown): string | null {
  if (value === null || value === undefined) return null;
  return String(value);
}

/**
 * Verifies the NOWPayments IPN signature and processes the status change idempotently.
 * Only "finished" payments settle an order. Partially paid invoices are flagged and never provisioned.
 */
export async function handleNowPaymentsWebhook(
  rawBody: string,
  signature: string | null
): Promise<{ status: number; body: Record<string, unknown> }> {
  const eventId = webhookEventId(rawBody);
  let payload: Record<string, unknown>;
  try {
    payload = JSON.parse(rawBody) as Record<string, unknown>;
  } catch {
    return { status: 400, body: { ok: false, error: 'Invalid JSON' } };
  }

  const existing = await prisma.webhook.findUnique({
    where: { provider_eventId: { provider: 'nowpayments', eventId } },
  });
  if (existing && ['PROCESSED', 'IGNORED'].includes(existing.status)) {
    return { status: 200, body: { ok: true, duplicate: true } };
  }

  const config = await getNowPaymentsConfig();
  const valid = verifyNowPaymentsSignature(rawBody, signature, config.ipnSecret ?? '');
  if (!valid) {
    await prisma.webhook.upsert({
      where: { provider_eventId: { provider: 'nowpayments', eventId } },
      create: {
        provider: 'nowpayments',
        eventId,
        eventType: asString(payload.payment_status),
        reference: asString(payload.order_id),
        status: 'INVALID_SIGNATURE',
        signatureValid: false,
        payload: payload as object,
        error: 'Invalid or missing x-nowpayments-sig signature.',
        processedAt: new Date(),
      },
      update: {
        status: 'INVALID_SIGNATURE',
        signatureValid: false,
        payload: payload as object,
        error: 'Invalid or missing x-nowpayments-sig signature.',
        processedAt: new Date(),
      },
    });
    return { status: 401, body: { ok: false, error: 'Invalid signature' } };
  }

  const webhook = await prisma.webhook.upsert({
    where: { provider_eventId: { provider: 'nowpayments', eventId } },
    create: {
      provider: 'nowpayments',
      eventId,
      eventType: asString(payload.payment_status),
      reference: asString(payload.order_id),
      status: 'RECEIVED',
      signatureValid: true,
      payload: payload as object,
    },
    update: { status: 'RECEIVED', signatureValid: true, payload: payload as object, error: null },
  });

  try {
    const status = normaliseProviderStatus(payload.payment_status);
    const mapping = mapCryptoStatus(status);
    const orderNumber = String(payload.order_id ?? '');
    const order = await prisma.order.findUnique({
      where: { orderNumber },
      include: { payments: { where: { gateway: 'nowpayments' }, orderBy: { createdAt: 'desc' } } },
    });
    if (!order || order.payments.length === 0) {
      await prisma.webhook.update({
        where: { id: webhook.id },
        data: { status: 'IGNORED', processedAt: new Date(), error: 'No matching NOWPayments payment for this order.' },
      });
      return { status: 200, body: { ok: true, ignored: true } };
    }
    const invoiceId = asString(payload.invoice_id);
    const providerPaymentId = asString(payload.payment_id);
    const payment =
      (invoiceId ? order.payments.find((p) => p.providerOrderId === invoiceId) : null) ??
      order.payments.find((p) => p.status === 'PENDING') ??
      order.payments[0];
    const txHash = asString(payload.payin_hash) ?? asString(payload.outcome_hash) ?? asString(payload.tx_hash);
    const priceAmount = asNumber(payload.price_amount);
    const priceCurrency = (asString(payload.price_currency) ?? 'usd').toUpperCase();
    const payCurrency = asString(payload.pay_currency);
    const payAddress = asString(payload.pay_address);
    const payAmount = asNumber(payload.pay_amount);
    const actuallyPaid = asNumber(payload.actually_paid);

    await prisma.payment.update({
      where: { id: payment.id },
      data: {
        providerPaymentId: providerPaymentId ?? payment.providerPaymentId,
        txHash: txHash ?? payment.txHash,
      },
    });
    await prisma.cryptoTransaction.upsert({
      where: { paymentId: payment.id },
      create: {
        paymentId: payment.id,
        provider: 'nowpayments',
        providerPaymentId,
        payCurrency,
        payAddress,
        payAmount: payAmount ?? undefined,
        actuallyPaid: actuallyPaid ?? undefined,
        priceAmount: priceAmount ?? undefined,
        priceCurrency,
        txHash,
        status: status || 'unknown',
        rawPayload: payload as object,
      },
      update: {
        providerPaymentId,
        payCurrency,
        payAddress,
        payAmount: payAmount ?? undefined,
        actuallyPaid: actuallyPaid ?? undefined,
        priceAmount: priceAmount ?? undefined,
        priceCurrency,
        txHash,
        status: status || 'unknown',
        rawPayload: payload as object,
      },
    });
    await prisma.paymentGatewayTransaction.upsert({
      where: { gateway_eventId: { gateway: 'nowpayments', eventId } },
      create: {
        paymentId: payment.id,
        gateway: 'nowpayments',
        eventId,
        reference: providerPaymentId ?? invoiceId,
        type: 'ipn',
        status: status || 'unknown',
        amount: priceAmount ?? undefined,
        currency: priceCurrency,
        signatureValid: true,
        payload: payload as object,
      },
      update: { status: status || 'unknown' },
    });

    let finalStatus: 'PROCESSED' | 'IGNORED' = 'PROCESSED';
    let note: string | null = null;

    if (mapping.settle && status === 'finished') {
      const expected = Number(payment.settlementAmount);
      const currencyOk = priceCurrency === 'USD';
      const amountOk = priceAmount !== null && priceAmount + 0.01 >= expected;
      if (!currencyOk || !amountOk) {
        finalStatus = 'IGNORED';
        note = 'NOWPayments finished event did not match the expected USD settlement amount.';
        await prisma.payment.update({
          where: { id: payment.id },
          data: { status: 'UNDERPAID', failureReason: 'Paid amount or currency does not match the invoice.' },
        });
      } else {
        await settleOrder(order.id, {
          gateway: 'nowpayments',
          paymentId: payment.id,
          providerPaymentId: providerPaymentId ?? undefined,
          txHash: txHash ?? undefined,
          raw: payload,
        });
      }
    } else if (mapping.internal === 'UNDERPAID') {
      await prisma.payment.update({
        where: { id: payment.id },
        data: { status: 'UNDERPAID', failureReason: 'Customer paid less than the invoice amount.' },
      });
      await notify(order.userId, {
        title: 'Partial crypto payment received',
        body: `Invoice ${order.orderNumber} was partially paid. Your service stays pending until the full amount is confirmed.`,
        type: 'WARNING',
        link: '/dashboard/transactions',
      });
    } else if (mapping.internal === 'FAILED') {
      await prisma.payment.update({ where: { id: payment.id }, data: { status: 'FAILED', failureReason: 'NOWPayments reported a failed payment.' } });
    } else if (mapping.internal === 'REFUNDED') {
      await prisma.payment.update({ where: { id: payment.id }, data: { status: 'REFUNDED', failureReason: 'Payment refunded by provider.' } });
    } else if (mapping.internal === 'EXPIRED') {
      if (payment.status === 'PENDING') {
        await prisma.payment.update({ where: { id: payment.id }, data: { status: 'EXPIRED', failureReason: 'Crypto invoice expired.' } });
      }
    } else if (mapping.internal === 'CANCELLED') {
      if (payment.status === 'PENDING') {
        await prisma.payment.update({ where: { id: payment.id }, data: { status: 'CANCELLED', failureReason: 'Payment session was cancelled by the provider.' } });
      }
    } else if (mapping.internal === 'PENDING') {
      finalStatus = 'IGNORED';
      note = `Awaiting final confirmation (${mapping.label}).`;
    } else {
      finalStatus = 'IGNORED';
      note = `Unhandled provider status: ${status}`;
    }

    await prisma.webhook.update({
      where: { id: webhook.id },
      data: { status: finalStatus, processedAt: new Date(), error: note },
    });
    return { status: 200, body: { ok: true, status: finalStatus } };
  } catch (error) {
    const message = error instanceof Error ? error.message : 'Webhook processing failed';
    await prisma.webhook.update({
      where: { id: webhook.id },
      data: { status: 'FAILED', error: message.slice(0, 1000), processedAt: new Date() },
    });
    return { status: 500, body: { ok: false, error: 'Webhook processing failed' } };
  }
}
