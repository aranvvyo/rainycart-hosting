import 'server-only';
import crypto from 'node:crypto';
import { timingSafeEqualString } from '../crypto';
import { logApi } from '../http';
import { withCircuitBreaker } from '../resilience';

/** Official FamGateway REST base. Docs: https://famgateway.in/docs/api-reference.php */
export const FAMGATEWAY_BASE = 'https://famgateway.in/api';

export class FamGatewayError extends Error {
  status: number | null;
  constructor(message: string, status: number | null = null) {
    super(message);
    this.name = 'FamGatewayError';
    this.status = status;
  }
}

type FamRequestOptions = { apiKey: string; method?: string; path: string; body?: unknown; timeoutMs?: number };

async function famRequest<T>({ apiKey, method = 'GET', path, body, timeoutMs = 12000 }: FamRequestOptions): Promise<T> {
  const started = Date.now();
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    const response = await fetch(`${FAMGATEWAY_BASE}${path}`, {
      method,
      headers: {
        'X-Api-Key': apiKey,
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
      source: 'famgateway',
      method,
      path: path.split('?')[0],
      statusCode: response.status,
      ok: response.ok,
      durationMs: Date.now() - started,
      error: response.ok ? null : `HTTP ${response.status}`,
    });
    if (!response.ok) {
      const message =
        (parsed as { message?: string; error?: string } | null)?.message ??
        (parsed as { error?: string } | null)?.error ??
        `FamGateway returned HTTP ${response.status}`;
      throw new FamGatewayError(message, response.status);
    }
    return parsed as T;
  } catch (error) {
    if (error instanceof FamGatewayError) throw error;
    const message = error instanceof Error && error.name === 'AbortError' ? 'FamGateway request timed out.' : 'Could not reach FamGateway.';
    await logApi({ source: 'famgateway', method, path: path.split('?')[0], ok: false, durationMs: Date.now() - started, error: message });
    throw new FamGatewayError(message, null);
  } finally {
    clearTimeout(timer);
  }
}

export interface FamOrderResponse {
  status: string;
  data?: {
    order_id: string;
    amount: string;
    payable_amount?: string;
    upi_id?: string;
    qr_url?: string;
    checkout_url?: string;
    upi_intent?: string;
    created_at_ist?: string;
    expires_at_ist?: string;
  };
  message?: string;
}

export async function createFamOrder(input: {
  apiKey: string;
  amountInr: number;
  customerName?: string;
  customerEmail?: string;
  customerPhone?: string;
  redirectUrl: string;
  webhookUrl: string;
}): Promise<NonNullable<FamOrderResponse['data']>> {
  if (!Number.isFinite(input.amountInr) || input.amountInr < 1) {
    throw new FamGatewayError('FamGateway order amount must be at least ₹1.00.');
  }
  const response = await withCircuitBreaker('payment:famgateway', () => famRequest<FamOrderResponse>({
    apiKey: input.apiKey,
    method: 'POST',
    path: '/create-order.php',
    body: {
      amount: Number(input.amountInr.toFixed(2)),
      customer_name: input.customerName,
      customer_email: input.customerEmail,
      customer_phone: input.customerPhone,
      redirect_url: input.redirectUrl,
      webhook_url: input.webhookUrl,
    },
  }), { failureThreshold: 5, cooldownMs: 60_000 });
  if (!response?.data?.order_id) {
    throw new FamGatewayError(response?.message || 'FamGateway did not return an order id.');
  }
  return response.data;
}

export interface FamVerification {
  paid: boolean;
  status: string;
  orderId: string | null;
  amount: number | null;
  payableAmount: number | null;
  utr: string | null;
  transactionId: string | null;
  senderName: string | null;
  raw: unknown;
}

/** Normalises the verified order payload. The API wraps data differently across versions. */
export function normaliseFamVerification(body: unknown): FamVerification {
  const root = (body ?? {}) as Record<string, unknown>;
  const data = ((root.data ?? root) ?? {}) as Record<string, unknown>;
  const status = String(data.payment_status ?? data.status ?? root.payment_status ?? root.status ?? '').toLowerCase();
  const paid = ['success', 'paid', 'completed', 'confirmed'].includes(status);
  const asNumber = (v: unknown) => {
    if (v === null || v === undefined || v === '') return null;
    const n = Number(v);
    return Number.isFinite(n) ? n : null;
  };
  return {
    paid,
    status,
    orderId: (data.order_id ?? root.order_id ?? null) as string | null,
    amount: asNumber(data.amount ?? root.amount),
    payableAmount: asNumber(data.payable_amount ?? data.amount_paid ?? data.amount ?? root.amount),
    utr: (data.utr ?? root.utr ?? null) as string | null,
    transactionId: (data.transaction_id ?? root.transaction_id ?? null) as string | null,
    senderName: (data.sender_name ?? root.sender_name ?? null) as string | null,
    raw: body,
  };
}

/** Authoritative server-to-server verification. Never use the browser redirect as proof of payment. */
export async function verifyFamOrder(apiKey: string, providerOrderId: string): Promise<FamVerification> {
  const body = await withCircuitBreaker('payment:famgateway', () => famRequest<unknown>({
    apiKey,
    method: 'GET',
    path: `/verify-order.php?order_id=${encodeURIComponent(providerOrderId)}`,
  }), { failureThreshold: 5, cooldownMs: 60_000 });
  return normaliseFamVerification(body);
}

/** X-FamGateway-Signature is HMAC-SHA256(raw body, API key) in hex. */
export function verifyFamWebhookSignature(rawBody: string, signature: string | null, apiKey: string): boolean {
  if (!signature || !apiKey) return false;
  const expected = crypto.createHmac('sha256', apiKey).update(rawBody).digest('hex');
  return timingSafeEqualString(signature.trim().toLowerCase(), expected);
}
