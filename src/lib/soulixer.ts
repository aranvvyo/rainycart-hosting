import 'server-only';
import { CircuitOpenError, withCircuitBreaker } from './resilience';

/**
 * Server-side Soulixer Reseller API client (spec v1.2.0).
 * Base URL: https://soulixer.in/api/v1/reseller
 * Auth: Bearer token from SOULIXER_API_TOKEN. The token never leaves the server.
 * Only GET requests are retried automatically. Mutations are never retried.
 */
export const SOULIXER_BASE_URL = 'https://soulixer.in/api/v1/reseller';
export const DEFAULT_TIMEOUT_MS = 15_000;
const MAX_RETRY_AFTER_MS = 30_000;

export class SoulixerError extends Error {
  status: number;
  upstreamStatus: number | null;
  retryAfter: number | null;
  details: string[] | null;

  constructor(message: string, options: { status?: number; upstreamStatus?: number | null; retryAfter?: number | null; details?: string[] | null } = {}) {
    super(message);
    this.name = 'SoulixerError';
    this.status = options.status ?? 502;
    this.upstreamStatus = options.upstreamStatus ?? null;
    this.retryAfter = options.retryAfter ?? null;
    this.details = options.details ?? null;
  }
}

export type SoulixerMethod = 'GET' | 'POST' | 'PUT' | 'PATCH' | 'DELETE';

export interface SoulixerMeta {
  current_page?: number;
  last_page?: number;
  per_page?: number;
  total?: number;
  total_pages?: number;
  has_next?: boolean;
}

export interface SoulixerEnvelope<T> {
  data?: T;
  meta?: SoulixerMeta;
}

export interface SoulixerPanel {
  id: number;
  slug: string;
  name: string;
  domain: string | null;
  domain_status: string;
  enabled: boolean;
  live: boolean;
  registration_open: boolean;
  created_at: string | null;
}

export interface SoulixerService {
  id: number;
  uuid: string;
  name: string | null;
  product: string | null;
  status: string;
  expires_at: string | null;
}

export interface SoulixerCustomer {
  id: number;
  panel_id: number;
  name: string;
  email: string;
  enabled: boolean;
  created_at: string | null;
}

export interface SoulixerAssignment {
  id: number;
  panel_id: number;
  customer_id: number;
  display_name: string | null;
  service: SoulixerService;
  created_at: string | null;
}

export interface SoulixerServiceDetails {
  service_id: number;
  name: string | null;
  uuid: string;
  node: string;
  limits: { cpu: number; memory: number; disk: number };
}

export interface SoulixerServiceResources {
  service_id: number;
  state: 'running' | 'offline' | 'starting' | 'stopping' | 'unknown';
  resources: {
    cpu_absolute: number;
    memory_bytes: number;
    disk_bytes: number;
    network_rx_bytes: number;
    network_tx_bytes: number;
    uptime: number;
  };
  updated_at: string | null;
}

export interface SoulixerPanelPage {
  data: SoulixerPanel[];
  meta?: SoulixerMeta;
}

/* ----------------------------- Error mapping ----------------------------- */

export const SOULIXER_MESSAGES: Record<number, string> = {
  401: 'Soulixer rejected the server credentials. Ask an administrator to check the Soulixer API token.',
  403: 'Soulixer denied this action. The Soulixer token does not have the required permission, or the account email is not verified.',
  404: 'Soulixer could not find this resource in the reseller account.',
  409: 'Soulixer reports that the current server state conflicts with this action. Refresh the service and try again.',
  422: 'Soulixer rejected one or more input values. Check the values and try again.',
  429: 'Soulixer rate limit reached. Wait a moment and try again.',
  502: 'Soulixer could not complete or confirm the operation. Refresh the service state before you try again.',
};

/** Upstream HTTP status to the status our proxy returns. A bad server token is a gateway problem, not a customer session problem. */
const RESPONSE_STATUS: Record<number, number> = {
  401: 502,
  403: 403,
  404: 404,
  409: 409,
  422: 422,
  429: 429,
  502: 502,
};

/** Removes anything that looks like a reseller token and shortens the text for user-facing output. */
export function sanitiseSoulixerMessage(text: unknown): string {
  return String(text ?? '')
    .replace(/rsl_[A-Za-z0-9._-]+/g, '[redacted]')
    .replace(/Bearer\s+\S+/gi, 'Bearer [redacted]')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, 220);
}

/** Collects validation details from `{ message, errors: { field: [msg] } }` without leaking secrets. */
export function soulixerDetails(body: unknown): string[] {
  if (!body || typeof body !== 'object') return [];
  const record = body as { message?: unknown; errors?: unknown };
  const out: string[] = [];
  if (record.errors && typeof record.errors === 'object') {
    for (const [field, value] of Object.entries(record.errors as Record<string, unknown>)) {
      if (Array.isArray(value)) {
        for (const item of value.slice(0, 3)) {
          const text = sanitiseSoulixerMessage(item);
          if (text) out.push(`${field}: ${text}`);
        }
      }
    }
  }
  if (out.length === 0 && typeof record.message === 'string') {
    const text = sanitiseSoulixerMessage(record.message);
    if (text) out.push(text);
  }
  return out.slice(0, 4);
}

export interface MappedSoulixerError {
  responseStatus: number;
  message: string;
  upstreamStatus: number;
  details: string[];
}

export function mapSoulixerStatus(status: number, body?: unknown): MappedSoulixerError {
  const details = soulixerDetails(body);
  const base = SOULIXER_MESSAGES[status] ?? (status >= 500 ? SOULIXER_MESSAGES[502] : `Soulixer rejected the request (HTTP ${status}).`);
  const responseStatus = RESPONSE_STATUS[status] ?? (status >= 500 ? 502 : status);
  return {
    responseStatus,
    message: details.length > 0 ? `${base} Details: ${details.join('; ')}` : base,
    upstreamStatus: status,
    details,
  };
}

export function parseRetryAfterMs(value: string | null, now = Date.now()): number | null {
  if (!value) return null;
  const trimmed = value.trim();
  if (/^\d+$/.test(trimmed)) return Math.min(Number(trimmed) * 1000, MAX_RETRY_AFTER_MS);
  const at = Date.parse(trimmed);
  if (Number.isNaN(at)) return null;
  return Math.min(Math.max(at - now, 0), MAX_RETRY_AFTER_MS);
}

export function retryDelayMs(attempt: number, retryAfterMs: number | null = null): number {
  if (retryAfterMs !== null) return retryAfterMs;
  return Math.min(300 * 2 ** attempt, 3000) + Math.floor(Math.random() * 100);
}

export function shouldRetry(method: string, status?: number): boolean {
  if (method.toUpperCase() !== 'GET') return false;
  if (status === undefined) return true; // network error or timeout
  return status === 429 || status === 500 || status === 502 || status === 503 || status === 504;
}

export interface SoulixerRequestOptions {
  query?: Record<string, string | number | boolean | null | undefined>;
  body?: unknown;
  timeoutMs?: number;
  maxRetries?: number;
  /** Test hook. Never pass a custom fetch in production code. */
  fetchImpl?: typeof fetch;
  sleep?: (ms: number) => Promise<void>;
}

const defaultSleep = (ms: number) => new Promise<void>((resolve) => setTimeout(resolve, ms));

function buildUrl(path: string, query?: SoulixerRequestOptions['query']): string {
  const url = new URL(`${SOULIXER_BASE_URL}${path.startsWith('/') ? path : `/${path}`}`);
  for (const [key, value] of Object.entries(query ?? {})) {
    if (value === undefined || value === null || value === '') continue;
    url.searchParams.set(key, String(value));
  }
  return url.toString();
}

/**
 * Calls the Soulixer Reseller API. Only idempotent GET calls retry with exponential backoff,
 * and GET calls honour Retry-After on 429. POST/PUT/PATCH/DELETE are sent exactly once.
 */
async function soulixerRequestInner<T = unknown>(method: SoulixerMethod, path: string, options: SoulixerRequestOptions = {}): Promise<SoulixerEnvelope<T>> {
  const token = process.env.SOULIXER_API_TOKEN?.trim();
  if (!token) {
    throw new SoulixerError('Soulixer is not configured on this server. Ask an administrator to set SOULIXER_API_TOKEN.', { status: 503 });
  }
  const doFetch = options.fetchImpl ?? fetch;
  const sleep = options.sleep ?? defaultSleep;
  const upper = method.toUpperCase() as SoulixerMethod;
  const maxRetries = upper === 'GET' ? Math.max(0, Math.min(options.maxRetries ?? 2, 3)) : 0;
  const timeoutMs = Math.max(1000, Math.min(options.timeoutMs ?? DEFAULT_TIMEOUT_MS, 60_000));
  const url = buildUrl(path, options.query);

  let lastError: SoulixerError | null = null;

  for (let attempt = 0; attempt <= maxRetries; attempt += 1) {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), timeoutMs);
    let response: Response;
    try {
      response = await doFetch(url, {
        method: upper,
        headers: {
          Authorization: `Bearer ${token}`,
          Accept: 'application/json',
          ...(options.body !== undefined ? { 'Content-Type': 'application/json' } : {}),
        },
        body: options.body !== undefined ? JSON.stringify(options.body) : undefined,
        signal: controller.signal,
        cache: 'no-store',
      });
    } catch (error) {
      clearTimeout(timer);
      const aborted = error instanceof Error && (error.name === 'AbortError' || error.name === 'TimeoutError');
      lastError = new SoulixerError(
        upper === 'GET'
          ? 'The Soulixer service did not respond in time. Try again.'
          : 'The Soulixer service did not confirm the operation. Refresh the service state before you try again.',
        { status: aborted ? 504 : 502 }
      );
      if (upper === 'GET' && attempt < maxRetries) {
        await sleep(retryDelayMs(attempt));
        continue;
      }
      throw lastError;
    }
    clearTimeout(timer);

    let parsed: unknown = null;
    const text = await response.text().catch(() => '');
    if (text) {
      try {
        parsed = JSON.parse(text);
      } catch {
        parsed = null;
      }
    }

    if (response.ok) {
      const envelope = (parsed && typeof parsed === 'object' ? parsed : {}) as SoulixerEnvelope<T>;
      return envelope;
    }

    const mapped = mapSoulixerStatus(response.status, parsed);
    const retryAfterMs = response.status === 429 ? parseRetryAfterMs(response.headers.get('retry-after')) : null;
    lastError = new SoulixerError(mapped.message, {
      status: mapped.responseStatus,
      upstreamStatus: response.status,
      retryAfter: retryAfterMs !== null ? Math.ceil(retryAfterMs / 1000) : null,
      details: mapped.details,
    });

    if (upper === 'GET' && shouldRetry(upper, response.status) && attempt < maxRetries) {
      await sleep(retryDelayMs(attempt, retryAfterMs));
      continue;
    }
    throw lastError;
  }

  throw lastError ?? new SoulixerError(SOULIXER_MESSAGES[502], { status: 502 });
}

/** Wraps the provider client in the shared circuit breaker: 5 failures in 60s opens for 60s. */
export async function soulixerRequest<T = unknown>(method: SoulixerMethod, path: string, options: SoulixerRequestOptions = {}): Promise<SoulixerEnvelope<T>> {
  try {
    return await withCircuitBreaker('provider:soulixer', () => soulixerRequestInner<T>(method, path, options), { failureThreshold: 5, cooldownMs: 30_000 });
  } catch (error) {
    if (error instanceof CircuitOpenError) throw new SoulixerError(error.message, { status: 503 });
    throw error;
  }
}

/* --------------------------- Typed API helpers --------------------------- */

export interface ListQuery {
  page?: number;
  per_page?: number;
}

function pageQuery(query: ListQuery = {}): Record<string, number | undefined> {
  const out: Record<string, number | undefined> = {};
  if (query.page !== undefined) out.page = Math.max(1, Math.min(1_000_000, Math.floor(query.page)));
  if (query.per_page !== undefined) out.per_page = Math.max(1, Math.min(100, Math.floor(query.per_page)));
  return out;
}

export const soulixerApi = {
  listPanels: (query: ListQuery = {}) => soulixerRequest<SoulixerPanel[]>('GET', '/panels', { query: pageQuery(query) }),
  getPanel: (panel: string) => soulixerRequest<SoulixerPanel>('GET', `/panels/${encodeURIComponent(panel)}`),
  listServices: (query: ListQuery = {}) => soulixerRequest<SoulixerService[]>('GET', '/services', { query: pageQuery(query) }),
  listPanelCustomers: (panel: string, query: ListQuery = {}) => soulixerRequest<SoulixerCustomer[]>('GET', `/panels/${encodeURIComponent(panel)}/customers`, { query: pageQuery(query) }),
  createPanelCustomer: (panel: string, body: { name: string; email: string; password: string }) => soulixerRequest<SoulixerCustomer>('POST', `/panels/${encodeURIComponent(panel)}/customers`, { body }),
  listPanelAssignments: (panel: string, query: ListQuery = {}) => soulixerRequest<SoulixerAssignment[]>('GET', `/panels/${encodeURIComponent(panel)}/assignments`, { query: pageQuery(query) }),
  createPanelAssignment: (panel: string, body: { service_id: number; customer_id: number; display_name?: string | null }) => soulixerRequest<SoulixerAssignment>('POST', `/panels/${encodeURIComponent(panel)}/assignments`, { body }),
  removePanelAssignment: (panel: string, assignment: number) => soulixerRequest<never>('DELETE', `/panels/${encodeURIComponent(panel)}/assignments/${assignment}`),
  getService: (service: number) => soulixerRequest<SoulixerServiceDetails>('GET', `/services/${service}`),
  getServiceResources: (service: number) => soulixerRequest<SoulixerServiceResources>('GET', `/services/${service}/resources`),
  sendPower: (service: number, signal: 'start' | 'stop' | 'restart') => soulixerRequest<{ service_id: number; signal: string; accepted: boolean }>('POST', `/services/${service}/power`, { body: { signal } }),
};

export async function listAllSoulixerServices(maxPages = 10): Promise<SoulixerService[]> {
  const services: SoulixerService[] = [];
  for (let page = 1; page <= maxPages; page += 1) {
    const result = await soulixerApi.listServices({ page, per_page: 100 });
    services.push(...(result.data ?? []));
    const lastPage = result.meta?.last_page ?? 1;
    if (page >= lastPage) break;
  }
  return services;
}
