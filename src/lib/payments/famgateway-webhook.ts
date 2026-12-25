import 'server-only';
import { prisma } from '../prisma';
import { getFamGatewayConfig } from '../settings';
import { verifyFamWebhookSignature } from './famgateway';
import { reconcileFamPayments, webhookEventId } from './service';

/**
 * FamGateway webhooks are only a trigger. The handler verifies the HMAC signature and then calls
 * /verify-order.php server-to-server before any order is marked paid. Amount is checked inside reconcile.
 */
export async function handleFamGatewayWebhook(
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
    where: { provider_eventId: { provider: 'famgateway', eventId } },
  });
  if (existing && ['PROCESSED', 'IGNORED'].includes(existing.status)) {
    return { status: 200, body: { ok: true, duplicate: true } };
  }

  const config = await getFamGatewayConfig();
  const orderId = String(payload.order_id ?? '');
  const providerStatus = String(payload.status ?? payload.event ?? '').toLowerCase();
  const valid = Boolean(config.apiKey) && verifyFamWebhookSignature(rawBody, signature, config.apiKey ?? '');
  if (!valid) {
    await prisma.webhook.upsert({
      where: { provider_eventId: { provider: 'famgateway', eventId } },
      create: {
        provider: 'famgateway',
        eventId,
        eventType: String(payload.event ?? providerStatus),
        reference: orderId || null,
        status: 'INVALID_SIGNATURE',
        signatureValid: false,
        payload: payload as object,
        error: 'Invalid or missing X-FamGateway-Signature.',
        processedAt: new Date(),
      },
      update: {
        status: 'INVALID_SIGNATURE',
        signatureValid: false,
        payload: payload as object,
        error: 'Invalid or missing X-FamGateway-Signature.',
        processedAt: new Date(),
      },
    });
    return { status: 401, body: { ok: false, error: 'Invalid signature' } };
  }

  const webhook = await prisma.webhook.upsert({
    where: { provider_eventId: { provider: 'famgateway', eventId } },
    create: {
      provider: 'famgateway',
      eventId,
      eventType: String(payload.event ?? providerStatus),
      reference: orderId || null,
      status: 'RECEIVED',
      signatureValid: true,
      payload: payload as object,
    },
    update: { status: 'RECEIVED', signatureValid: true, payload: payload as object, error: null },
  });

  try {
    const payment = await prisma.payment.findUnique({
      where: { gateway_providerOrderId: { gateway: 'famgateway', providerOrderId: orderId } },
      include: { order: true },
    });
    if (!payment) {
      await prisma.webhook.update({
        where: { id: webhook.id },
        data: { status: 'IGNORED', processedAt: new Date(), error: 'No payment matches this FamGateway order id.' },
      });
      return { status: 200, body: { ok: true, ignored: true } };
    }
    await prisma.paymentGatewayTransaction.upsert({
      where: { gateway_eventId: { gateway: 'famgateway', eventId } },
      create: {
        paymentId: payment.id,
        gateway: 'famgateway',
        eventId,
        reference: String(payload.utr ?? payload.transaction_id ?? orderId),
        type: 'webhook',
        status: providerStatus || 'unknown',
        amount: payload.amount !== undefined ? Number(payload.amount) : undefined,
        currency: 'INR',
        signatureValid: true,
        payload: payload as object,
      },
      update: { status: providerStatus || 'unknown' },
    });

    // Always verify with the provider before settling.
    const result = await reconcileFamPayments(payment.orderId);
    if (result.orderStatus && !['PENDING_PAYMENT', 'FAILED'].includes(result.orderStatus)) {
      await prisma.webhook.update({
        where: { id: webhook.id },
        data: { status: 'PROCESSED', processedAt: new Date(), error: null },
      });
      return { status: 200, body: { ok: true, processed: true } };
    }
    await prisma.webhook.update({
      where: { id: webhook.id },
      data: {
        status: 'FAILED',
        processedAt: new Date(),
        error: 'Provider has not confirmed a matching successful payment. Verification will retry.',
      },
    });
    return { status: 502, body: { ok: false, error: 'Payment is not confirmed yet' } };
  } catch (error) {
    const message = error instanceof Error ? error.message : 'Webhook processing failed';
    await prisma.webhook.update({
      where: { id: webhook.id },
      data: { status: 'FAILED', error: message.slice(0, 1000), processedAt: new Date() },
    });
    return { status: 500, body: { ok: false, error: 'Webhook processing failed' } };
  }
}
