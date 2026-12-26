import { log } from './logger';

/**
 * Lightweight circuit breaker for external providers. State is per server instance; this is
 * intentional so a Redis outage can never disable the breaker itself. Financial calls are never
 * retried automatically unless the caller passes an idempotency key.
 */
type BreakerState = { failures: number; openedAt: number | null; halfOpen: boolean };

const globalState = globalThis as unknown as { swappyBreakers?: Map<string, BreakerState> };
const breakers = (globalState.swappyBreakers ??= new Map<string, BreakerState>());

export class CircuitOpenError extends Error {
  service: string;
  retryAfterSeconds: number;
  constructor(service: string, retryAfterSeconds: number) {
    super(`${service} is temporarily unavailable after repeated failures. Please try again in ${retryAfterSeconds}s.`);
    this.name = 'CircuitOpenError';
    this.service = service;
    this.retryAfterSeconds = retryAfterSeconds;
  }
}

export interface BreakerOptions {
  failureThreshold?: number;
  cooldownMs?: number;
  successThreshold?: number;
  name?: string;
}

function stateFor(name: string): BreakerState {
  let state = breakers.get(name);
  if (!state) {
    state = { failures: 0, openedAt: null, halfOpen: false };
    breakers.set(name, state);
  }
  return state;
}

export async function withCircuitBreaker<T>(name: string, fn: () => Promise<T>, options: BreakerOptions = {}): Promise<T> {
  const threshold = options.failureThreshold ?? 5;
  const cooldown = options.cooldownMs ?? 60_000;
  const state = stateFor(name);
  const now = Date.now();
  if (state.openedAt !== null) {
    if (now - state.openedAt < cooldown) {
      throw new CircuitOpenError(name, Math.ceil((cooldown - (now - state.openedAt)) / 1000));
    }
    if (state.halfOpen) {
      throw new CircuitOpenError(name, Math.ceil(cooldown / 1000));
    }
    state.halfOpen = true;
  }
  try {
    const result = await fn();
    state.failures = 0;
    state.openedAt = null;
    state.halfOpen = false;
    return result;
  } catch (error) {
    state.failures += 1;
    state.halfOpen = false;
    if (state.failures >= threshold) {
      state.openedAt = Date.now();
      log('warn', 'circuit.opened', { service: name, failures: state.failures, cooldownMs: cooldown });
    }
    throw error;
  }
}

export function breakerSnapshot(): Record<string, { failures: number; open: boolean; retryAfterSeconds: number }> {
  const out: Record<string, { failures: number; open: boolean; retryAfterSeconds: number }> = {};
  for (const [name, state] of breakers) {
    const remaining = state.openedAt === null ? 0 : Math.max(0, Math.ceil((60_000 - (Date.now() - state.openedAt)) / 1000));
    out[name] = { failures: state.failures, open: state.openedAt !== null && remaining > 0, retryAfterSeconds: remaining };
  }
  return out;
}

export function resetBreakers(): void {
  breakers.clear();
}

/** Exponential backoff with jitter for safe (non-financial) read operations. */
export async function retrySafe<T>(
  fn: () => Promise<T>,
  options: { attempts?: number; baseDelayMs?: number; isRetryable?: (error: unknown) => boolean } = {}
): Promise<T> {
  const attempts = Math.max(1, options.attempts ?? 3);
  const base = options.baseDelayMs ?? 200;
  let lastError: unknown;
  for (let attempt = 1; attempt <= attempts; attempt += 1) {
    try {
      return await fn();
    } catch (error) {
      lastError = error;
      if (attempt === attempts || (options.isRetryable && !options.isRetryable(error))) throw error;
      const delay = Math.min(3000, base * 2 ** (attempt - 1)) * (0.75 + Math.random() * 0.5);
      await new Promise((resolve) => setTimeout(resolve, delay));
    }
  }
  throw lastError;
}
