import crypto from 'node:crypto';

type Level = 'debug' | 'info' | 'warn' | 'error';

const SENSITIVE_KEY = /pass(word)?|secret|token|otp|code|authorization|api[-_]?key|cookie|database_url|encryption_key|private[-_]?key/i;

/** Removes secrets and oversized values before a log line is written. */
export function redact(value: unknown, depth = 0): unknown {
  if (depth > 4) return '[truncated]';
  if (value === null || value === undefined) return value;
  if (typeof value === 'string') {
    if (value.length > 500) return `${value.slice(0, 500)}…`;
    return value.replace(/(bearer\s+)[a-z0-9._~+/=-]+/gi, '$1[redacted]');
  }
  if (typeof value !== 'object') return value;
  if (Array.isArray(value)) return value.slice(0, 20).map((item) => redact(item, depth + 1));
  const out: Record<string, unknown> = {};
  for (const [key, item] of Object.entries(value as Record<string, unknown>)) {
    out[key] = SENSITIVE_KEY.test(key) ? '[redacted]' : redact(item, depth + 1);
  }
  return out;
}

export function log(level: Level, event: string, fields: Record<string, unknown> = {}): void {
  const record = {
    timestamp: new Date().toISOString(),
    level,
    event,
    ...(redact(fields) as Record<string, unknown>),
  };
  const line = JSON.stringify(record);
  if (level === 'error') console.error(line);
  else if (level === 'warn') console.warn(line);
  else console.log(line);
}

export function logError(event: string, error: unknown, fields: Record<string, unknown> = {}): void {
  log('error', event, {
    ...fields,
    error: error instanceof Error ? { name: error.name, message: error.message, stack: error.stack?.split('\n').slice(0, 4).join('\n') } : String(error),
  });
}

export function newRequestId(): string {
  return crypto.randomUUID();
}

/** Structured request completion log used by API handlers and providers. */
export function logRequest(input: {
  requestId?: string | null;
  method: string;
  path: string;
  status: number;
  durationMs: number;
  userId?: string | null;
  error?: unknown;
}): void {
  const level: Level = input.status >= 500 ? 'error' : input.status >= 400 ? 'warn' : 'info';
  log(level, 'http.request', {
    requestId: input.requestId ?? undefined,
    method: input.method,
    path: input.path.split('?')[0],
    status: input.status,
    durationMs: input.durationMs,
    userId: input.userId ?? undefined,
    ...(input.error ? { error: input.error instanceof Error ? input.error.message : String(input.error) } : {}),
  });
}
