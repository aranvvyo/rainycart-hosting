import 'server-only';
import { FamGatewayError, createFamOrder, verifyFamOrder, verifyFamWebhookSignature } from './famgateway';
import { NowPaymentsError, createNowInvoice, getNowPayment, verifyNowPaymentsSignature } from './nowpayments';

/**
 * Modular payment provider registry. Checkout only depends on this interface, so a new gateway
 * (for example Razorpay or PayPal) can be added by implementing PaymentProvider and registering it.
 * Only endpoints documented by the provider are used here; nothing is simulated.
 */
export interface PaymentProvider {
  code: string;
  label: string;
  settlementCurrencies: string[];
  supportsRefund: boolean;
  supportsWebhook: boolean;
  createCheckout: (input: {
    apiKey: string;
    amount: number;
    currency: string;
    orderId: string;
    description: string;
    customer: { name: string; email: string; phone?: string | null };
    urls: { success: string; cancel: string; webhook: string };
  }) => Promise<{ providerOrderId: string; checkoutUrl: string | null; qrUrl?: string | null; upiIntent?: string | null; expiresAt?: Date | null; raw: unknown }>;
  verifyPayment?: (apiKey: string, providerOrderId: string) => Promise<unknown>;
  verifyWebhookSignature?: (rawBody: string, signature: string | null, secret: string) => boolean;
}

export const paymentProviders: PaymentProvider[] = [
  {
    code: 'famgateway',
    label: 'UPI via FamGateway',
    settlementCurrencies: ['INR'],
    supportsRefund: false,
    supportsWebhook: true,
    async createCheckout(input) {
      const result = await createFamOrder({
        apiKey: input.apiKey,
        amountInr: input.amount,
        customerName: input.customer.name,
        customerEmail: input.customer.email,
        customerPhone: input.customer.phone ?? undefined,
        redirectUrl: input.urls.success,
        webhookUrl: input.urls.webhook,
      });
      return {
        providerOrderId: result.order_id,
        checkoutUrl: result.checkout_url ?? null,
        qrUrl: result.qr_url ?? null,
        upiIntent: result.upi_intent ?? null,
        expiresAt: null,
        raw: result,
      };
    },
    async verifyPayment(apiKey, providerOrderId) {
      return verifyFamOrder(apiKey, providerOrderId);
    },
    verifyWebhookSignature: verifyFamWebhookSignature,
  },
  {
    code: 'nowpayments',
    label: 'Cryptocurrency via NOWPayments',
    settlementCurrencies: ['USD'],
    supportsRefund: false,
    supportsWebhook: true,
    async createCheckout(input) {
      const invoice = await createNowInvoice(input.apiKey, {
        priceAmountUsd: input.amount,
        orderId: input.orderId,
        description: input.description,
        ipnCallbackUrl: input.urls.webhook,
        successUrl: input.urls.success,
        cancelUrl: input.urls.cancel,
      });
      return {
        providerOrderId: String(invoice.id),
        checkoutUrl: invoice.invoice_url,
        expiresAt: invoice.valid_till ? new Date(invoice.valid_till) : null,
        raw: invoice,
      };
    },
    async verifyPayment(apiKey, providerPaymentId) {
      return getNowPayment(apiKey, providerPaymentId);
    },
    verifyWebhookSignature: verifyNowPaymentsSignature,
  },
];

export function getPaymentProvider(code: string): PaymentProvider | null {
  return paymentProviders.find((provider) => provider.code === code) ?? null;
}

export { FamGatewayError, NowPaymentsError };
