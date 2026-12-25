import { NextRequest, NextResponse } from 'next/server';
import { prisma } from './prisma';

export function ok<T>(data: T, init?: number) {
  return NextResponse.json({ ok: true, data }, { status: init ?? 200 });
}

export function fail(message: string, status = 400, extra?: Record<string, unknown>) {
  return NextResponse.json({ ok: false, error: message, ...(extra ?? {}) }, { status });
}

export function getClientIp(request: Request): string {
  const forwarded = request.headers.get('x-forwarded-for');
  if (forwarded) return forwarded.split(',')[0].trim();
  return request.headers.get('x-real-ip') ?? 'unknown';
}

/** CSRF defence for cookie-authenticated mutations: Origin/Referer must match this host. */
export function isSameOrigin(request: Request): boolean {
  const origin = request.headers.get('origin');
  const referer = request.headers.get('referer');
  const host = request.headers.get('x-forwarded-host') ?? request.headers.get('host');
  if (!host) return false;
  const allowed = new Set<string>();
  if (process.env.APP_URL) {
    try {
      allowed.add(new URL(process.env.APP_URL).host);
    } catch {
      /* ignore malformed APP_URL */
    }
  }
  allowed.add(host);
  const source = origin ?? (referer ? new URL(referer).origin : null);
  if (!source) return false;
  try {
    return allowed.has(new URL(source).host);
  } catch {
    return false;
  }
}

export async function readJson<T = unknown>(request: Request): Promise<T | null> {
  try {
    return (await request.json()) as T;
  } catch {
    return null;
  }
}

export function tooMany(retryAfterSeconds = 60) {
  return NextResponse.json(
    { ok: false, error: 'Too many requests. Please wait and try again.' },
    { status: 429, headers: { 'Retry-After': String(retryAfterSeconds) } }
  );
}

type Bucket = { count: number; resetAt: number };
const buckets = new Map<string, Bucket>();

/** In-process fixed window limiter for auth and poll endpoints. Reseller API limits are DB-backed. */
export function rateLimit(key: string, limit: number, windowMs: number): { allowed: boolean; retryAfter: number } {
  const now = Date.now();
  if (buckets.size > 5000) {
    for (const [k, b] of buckets) if (b.resetAt < now) buckets.delete(k);
  }
  const bucket = buckets.get(key);
  if (!bucket || bucket.resetAt <= now) {
    buckets.set(key, { count: 1, resetAt: now + windowMs });
    return { allowed: true, retryAfter: 0 };
  }
  bucket.count += 1;
  if (bucket.count > limit) {
    return { allowed: false, retryAfter: Math.ceil((bucket.resetAt - now) / 1000) };
  }
  return { allowed: true, retryAfter: 0 };
}

export async function logApi(input: {
  source: string;
  apiKeyId?: string | null;
  resellerId?: string | null;
  method: string;
  path: string;
  statusCode?: number | null;
  ok?: boolean;
  durationMs?: number | null;
  reference?: string | null;
  error?: string | null;
}) {
  try {
    await prisma.apiLog.create({
      data: {
        source: input.source,
        apiKeyId: input.apiKeyId ?? null,
        resellerId: input.resellerId ?? null,
        method: input.method,
        path: input.path,
        statusCode: input.statusCode ?? null,
        ok: input.ok ?? false,
        durationMs: input.durationMs ?? null,
        reference: input.reference ?? null,
        error: input.error ? input.error.slice(0, 1000) : null,
      },
    });
  } catch (error) {
    console.error('[api-log] could not persist log', error);
  }
}

export async function audit(input: {
  userId?: string | null;
  action: string;
  entity?: string | null;
  entityId?: string | null;
  metadata?: Record<string, unknown>;
  ip?: string | null;
}) {
  try {
    await prisma.auditLog.create({
      data: {
        userId: input.userId ?? null,
        action: input.action,
        entity: input.entity ?? null,
        entityId: input.entityId ?? null,
        metadata: (input.metadata ?? {}) as object,
        ip: input.ip ?? null,
      },
    });
  } catch (error) {
    console.error('[audit] could not persist audit log', error);
  }
}

export function parsePagination(request: Request, defaultLimit = 50): { page: number; limit: number; skip: number } {
  const url = new URL(request.url);
  const page = Math.max(1, Number(url.searchParams.get('page') ?? 1) || 1);
  const limit = Math.min(100, Math.max(1, Number(url.searchParams.get('limit') ?? defaultLimit) || defaultLimit));
  return { page, limit, skip: (page - 1) * limit };
}
