import 'server-only';
import crypto from 'node:crypto';
import { timingSafeEqualString } from '../crypto';
import { logApi } from '../http';
import { withCircuitBreaker } from '../resilience';

/** NOWPayments REST API. Docs: https://nowpayments.io/doc/ */
export const NOWPAYMENTS_BASE = 'https://api.nowpayments.io/v1';

export class NowPaymentsError extends Error {
  status: number | null;
  constructor(message: string, status: number | null = null) {
    super(message);
    this.name = 'NowPaymentsError';
    this.status = status;
  }
}

async function npRequest<T>(
  apiKey: string,
  method: string,
  path: string,
  body?: unknown,
  timeoutMs = 12000
): Promise<T> {
  const started = Date.now();
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    const response = await fetch(`${NOWPAYMENTS_BASE}${path}`, {
      method,
      headers: {
        'x-api-key': apiKey,
        Accept: 'application/json',
        ...(body ? { 'Content-Type': 'application/json' } : {}),
      },
      body: body ? JSON.stringify(body) : undefined,
      signal: controller.signal,
      cache: 'no-store',
    });
    const text = await response.text();
    let parsed: unknown = null;
    try {
      parsed = text ? JSON.parse(text) : null;
    } catch {
      parsed = null;
    }
    await logApi({
      source: 'nowpayments',
      method,
      path: path.split('?')[0],
      statusCode: response.status,
      ok: response.ok,
      durationMs: Date.now() - started,
      error: response.ok ? null : `HTTP ${response.status}`,
    });
    if (!response.ok) {
      const err = parsed as { message?: string; code?: string } | null;
      throw new NowPaymentsError(err?.message || `NOWPayments returned HTTP ${response.status}`, response.status);
    }
    return parsed as T;
  } catch (error) {
    if (error instanceof NowPaymentsError) throw error;
    const message = error instanceof Error && error.name === 'AbortError' ? 'NOWPayments request timed out.' : 'Could not reach NOWPayments.';
    await logApi({ source: 'nowpayments', method, path: path.split('?')[0], ok: false, durationMs: Date.now() - started, error: message });
    throw new NowPaymentsError(message, null);
  } finally {
    clearTimeout(timer);
  }
}

export interface NowInvoice {
  id: string | number;
  order_id: string;
  invoice_url: string;
  price_amount?: number;
  price_currency?: string;
  created_at?: string;
  updated_at?: string;
  valid_till?: string;
}

export async function createNowInvoice(
  apiKey: string,
  input: {
    priceAmountUsd: number;
    orderId: string;
    description: string;
    ipnCallbackUrl: string;
    successUrl: string;
    cancelUrl: string;
  }
): Promise<NowInvoice> {
  const invoice = await withCircuitBreaker('payment:nowpayments', () => npRequest<NowInvoice>(apiKey, 'POST', '/invoice', {
    price_amount: Number(input.priceAmountUsd.toFixed(2)),
    price_currency: 'usd',
    order_id: input.orderId,
    order_description: input.description,
    ipn_callback_url: input.ipnCallbackUrl,
    success_url: input.successUrl,
    cancel_url: input.cancelUrl,
  }), { failureThreshold: 5, cooldownMs: 60_000 });
  if (!invoice?.invoice_url || !invoice?.id) {
    throw new NowPaymentsError('NOWPayments did not return an invoice URL.');
  }
  return invoice;
}

export async function getNowPayment(apiKey: string, paymentId: string): Promise<Record<string, unknown>> {
  return withCircuitBreaker('payment:nowpayments', () => npRequest<Record<string, unknown>>(apiKey, 'GET', `/payment/${encodeURIComponent(paymentId)}`), { failureThreshold: 5, cooldownMs: 60_000 });
}

function sortDeep(value: unknown): unknown {
  if (Array.isArray(value)) return value.map(sortDeep);
  if (value && typeof value === 'object') {
    const obj = value as Record<string, unknown>;
    return Object.keys(obj)
      .sort()
      .reduce<Record<string, unknown>>((result, key) => {
        result[key] = sortDeep(obj[key]);
        return result;
      }, {});
  }
  return value;
}

/** x-nowpayments-sig = HMAC-SHA512(secret, JSON.stringify(keys sorted deeply, compact)). */
export function verifyNowPaymentsSignature(rawBody: string, signature: string | null, ipnSecret: string): boolean {
  if (!signature || !ipnSecret) return false;
  try {
    const parsed = JSON.parse(rawBody);
    const canonical = JSON.stringify(sortDeep(parsed));
    const expected = crypto.createHmac('sha512', ipnSecret).update(canonical).digest('hex');
    return timingSafeEqualString(signature.trim().toLowerCase(), expected);
  } catch {
    return false;
  }
}
