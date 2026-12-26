import { log } from './logger';

/**
 * Optional Redis cache backed by Upstash Redis REST (works on serverless/Vercel without TCP).
 * Env: UPSTASH_REDIS_REST_URL + UPSTASH_REDIS_REST_TOKEN (or Vercel KV_REST_API_URL/KV_REST_API_TOKEN).
 * When Redis is absent or unhealthy every helper falls back to a short-lived in-process cache.
 * Redis is never used as the source of truth for money, orders or sessions.
 */

type RedisReply = { result?: unknown; error?: string };
type CacheEntry = { value: string; expiresAt: number };

const globalState = globalThis as unknown as {
  swappyMemoryCache?: Map<string, CacheEntry>;
  swappyRedisDownUntil?: number;
  swappyCacheStats?: { hits: number; misses: number; sets: number; errors: number; fallbackLoads: number };
  swappyInflightCache?: Map<string, Promise<unknown>>;
  swappyVersionCache?: Map<string, { value: string; expiresAt: number }>;
};

const memory = (globalState.swappyMemoryCache ??= new Map());
const inflight = (globalState.swappyInflightCache ??= new Map());
const versions = (globalState.swappyVersionCache ??= new Map());
const stats = (globalState.swappyCacheStats ??= { hits: 0, misses: 0, sets: 0, errors: 0, fallbackLoads: 0 });

const MEMORY_MAX_ENTRIES = 2000;
const VERSION_TTL_MS = 30_000;

function redisEnv(): { url: string; token: string } | null {
  const url = process.env.UPSTASH_REDIS_REST_URL || process.env.KV_REST_API_URL || '';
  const token = process.env.UPSTASH_REDIS_REST_TOKEN || process.env.KV_REST_API_TOKEN || '';
  if (!url || !token) return null;
  return { url: url.replace(/\/+$/, ''), token };
}

export function isRedisConfigured(): boolean {
  return Boolean(redisEnv());
}

function redisAvailable(): boolean {
  const downUntil = globalState.swappyRedisDownUntil ?? 0;
  return isRedisConfigured() && Date.now() >= downUntil;
}

function markRedisFailure(error: unknown): void {
  globalState.swappyRedisDownUntil = Date.now() + 30_000;
  stats.errors += 1;
  log('warn', 'redis.unavailable', { error: error instanceof Error ? error.message : String(error), fallbackMs: 30_000 });
}

async function redisFetch(path: string, body: unknown, timeoutMs = 1500): Promise<unknown> {
  const env = redisEnv();
  if (!env) throw new Error('Redis is not configured.');
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    const response = await fetch(`${env.url}${path}`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${env.token}`, 'Content-Type': 'application/json' },
      body: JSON.stringify(body),
      signal: controller.signal,
      cache: 'no-store',
    });
    if (!response.ok) throw new Error(`Redis REST returned HTTP ${response.status}`);
    return await response.json();
  } finally {
    clearTimeout(timer);
  }
}

async function command<T = unknown>(args: (string | number)[]): Promise<T | null> {
  if (!redisAvailable()) return null;
  try {
    const body = (await redisFetch('', args)) as RedisReply;
    if (body?.error) throw new Error(body.error);
    return (body?.result ?? null) as T | null;
  } catch (error) {
    markRedisFailure(error);
    return null;
  }
}

function memoryGet<T>(key: string): T | null {
  const row = memory.get(key);
  if (!row) return null;
  if (row.expiresAt <= Date.now()) {
    memory.delete(key);
    return null;
  }
  try {
    return JSON.parse(row.value) as T;
  } catch {
    return null;
  }
}

function memorySet(key: string, value: unknown, ttlSeconds: number): void {
  if (memory.size >= MEMORY_MAX_ENTRIES) {
    const now = Date.now();
    for (const [k, row] of memory) if (row.expiresAt <= now) memory.delete(k);
    if (memory.size >= MEMORY_MAX_ENTRIES) {
      const first = memory.keys().next().value;
      if (first) memory.delete(first);
    }
  }
  memory.set(key, { value: JSON.stringify(value), expiresAt: Date.now() + ttlSeconds * 1000 });
}

/** Bumps a namespace version so every cached key in that namespace is invalidated at once. */
export async function bumpCacheVersion(namespace: string): Promise<void> {
  const localKey = `${namespace}`;
  const next = String(Date.now());
  versions.set(localKey, { value: next, expiresAt: Date.now() + VERSION_TTL_MS });
  if (!isRedisConfigured()) return;
  try {
    const body = (await redisFetch('/incr', ['INCR', `swappy:ver:${namespace}`])) as RedisReply;
    if (typeof body?.result === 'number') {
      versions.set(localKey, { value: `${body.result}-${Date.now()}`, expiresAt: Date.now() + VERSION_TTL_MS });
    }
  } catch (error) {
    markRedisFailure(error);
  }
}

async function getCacheVersion(namespace: string): Promise<string> {
  const cached = versions.get(namespace);
  if (cached && cached.expiresAt > Date.now()) return cached.value;
  const remote = isRedisConfigured() ? await command<string>(['GET', `swappy:ver:${namespace}`]) : null;
  const value = remote ?? '0';
  versions.set(namespace, { value, expiresAt: Date.now() + VERSION_TTL_MS });
  return value;
}

export async function cacheGet<T>(key: string): Promise<T | null> {
  if (redisAvailable()) {
    const raw = await command<string>(['GET', key]);
    if (raw !== null) {
      stats.hits += 1;
      try {
        return JSON.parse(raw) as T;
      } catch {
        return null;
      }
    }
  }
  const local = memoryGet<T>(key);
  if (local !== null) {
    stats.hits += 1;
    return local;
  }
  stats.misses += 1;
  return null;
}

export async function cacheSet(key: string, value: unknown, ttlSeconds: number): Promise<void> {
  const ttl = Math.max(1, Math.floor(ttlSeconds));
  memorySet(key, value, ttl);
  stats.sets += 1;
  if (!redisAvailable()) return;
  try {
    const body = (await redisFetch('', ['SET', key, JSON.stringify(value), 'EX', ttl])) as RedisReply;
    if (body?.error) throw new Error(body.error);
  } catch (error) {
    markRedisFailure(error);
  }
}

export async function cacheDel(...keys: string[]): Promise<void> {
  for (const key of keys) memory.delete(key);
  if (!redisAvailable() || keys.length === 0) return;
  try {
    await redisFetch('/del', ['DEL', ...keys]);
  } catch (error) {
    markRedisFailure(error);
  }
}

/**
 * Read-through cache with TTL, versioned keys, local stampede dedupe and a Redis lock.
 * If Redis is unavailable it still works from the in-process cache / database.
 */
export async function cacheRemember<T>(
  namespace: string,
  id: string,
  ttlSeconds: number,
  loader: () => Promise<T>
): Promise<T> {
  const version = await getCacheVersion(namespace);
  const key = `swappy:v1:${namespace}:v${version}:${id}`;
  const hit = await cacheGet<T>(key);
  if (hit !== null) return hit;

  const localKey = `${key}`;
  const existing = inflight.get(localKey);
  if (existing) return existing as Promise<T>;

  const task = (async () => {
    let lockToken: string | null = null;
    if (redisAvailable()) {
      lockToken = `${Date.now()}-${Math.random().toString(36).slice(2)}`;
      try {
        const body = (await redisFetch('', ['SET', `swappy:lock:${key}`, lockToken, 'NX', 'EX', 10])) as RedisReply;
        if (body?.result !== 'OK') {
          // Another instance is loading this key. Wait briefly for its cache write.
          for (let attempt = 0; attempt < 8; attempt += 1) {
            await new Promise((resolve) => setTimeout(resolve, 100 + attempt * 40));
            const waited = await cacheGet<T>(key);
            if (waited !== null) return waited;
          }
          lockToken = null;
        }
      } catch (error) {
        markRedisFailure(error);
        lockToken = null;
      }
    }
    try {
      stats.fallbackLoads += 1;
      const value = await loader();
      if (value !== undefined && value !== null) await cacheSet(key, value, ttlSeconds);
      return value;
    } finally {
      if (lockToken) {
        try {
          await redisFetch('/eval', ['EVAL', "if redis.call('get', KEYS[1]) == ARGV[1] then return redis.call('del', KEYS[1]) else return 0 end", '1', `swappy:lock:${key}`, lockToken]);
        } catch {
          /* lock expires on its own */
        }
      }
    }
  })();

  inflight.set(localKey, task);
  try {
    return await task;
  } finally {
    inflight.delete(localKey);
  }
}

export interface RateLimitResult {
  allowed: boolean;
  retryAfter: number;
  limit: number;
  remaining: number;
}

const memoryBuckets = new Map<string, { count: number; resetAt: number }>();

/** Distributed fixed-window rate limit. Falls back to an in-process limiter when Redis is down. */
export async function distributedRateLimit(key: string, limit: number, windowMs: number): Promise<RateLimitResult> {
  const windowSeconds = Math.max(1, Math.ceil(windowMs / 1000));
  const now = Date.now();
  if (redisAvailable()) {
    try {
      const redisKey = `swappy:rl:${key}`;
      const replies = (await redisFetch('/pipeline', [
        ['SET', redisKey, '0', 'PX', windowMs, 'NX'],
        ['INCR', redisKey],
        ['PTTL', redisKey],
      ])) as RedisReply[] | null;
      if (Array.isArray(replies) && !replies[0]?.error && !replies[1]?.error) {
        const count = Number(replies[1]?.result ?? 0);
        const pttl = Number(replies[2]?.result ?? windowMs);
        const retryAfter = Math.max(1, Math.ceil((pttl > 0 ? pttl : windowMs) / 1000));
        return {
          allowed: count <= limit,
          retryAfter: count <= limit ? 0 : retryAfter,
          limit,
          remaining: Math.max(0, limit - count),
        };
      }
    } catch (error) {
      markRedisFailure(error);
    }
  }
  if (memoryBuckets.size > 5000) {
    for (const [k, b] of memoryBuckets) if (b.resetAt < now) memoryBuckets.delete(k);
  }
  const bucket = memoryBuckets.get(key);
  if (!bucket || bucket.resetAt <= now) {
    memoryBuckets.set(key, { count: 1, resetAt: now + windowMs });
    return { allowed: true, retryAfter: 0, limit, remaining: Math.max(0, limit - 1) };
  }
  bucket.count += 1;
  if (bucket.count > limit) {
    return { allowed: false, retryAfter: Math.ceil((bucket.resetAt - now) / 1000), limit, remaining: 0 };
  }
  return { allowed: true, retryAfter: 0, limit, remaining: Math.max(0, limit - bucket.count) };
}

export async function redisHealth(): Promise<{ configured: boolean; reachable: boolean; circuitOpen: boolean }> {
  const configured = isRedisConfigured();
  if (!configured) return { configured: false, reachable: false, circuitOpen: false };
  const circuitOpen = !redisAvailable();
  if (circuitOpen) return { configured, reachable: false, circuitOpen };
  try {
    const body = (await redisFetch('', ['PING'])) as RedisReply;
    return { configured, reachable: body?.result === 'PONG', circuitOpen: false };
  } catch {
    markRedisFailure(new Error('PING failed'));
    return { configured, reachable: false, circuitOpen: true };
  }
}

export function cacheStats() {
  const total = stats.hits + stats.misses;
  return {
    ...stats,
    hitRatio: total > 0 ? Math.round((stats.hits / total) * 1000) / 1000 : 0,
    memoryEntries: memory.size,
    redisConfigured: isRedisConfigured(),
    redisCircuitOpen: !redisAvailable() && isRedisConfigured(),
  };
}

export function clearMemoryCache(): void {
  memory.clear();
  memoryBuckets.clear();
  versions.clear();
  inflight.clear();
}
