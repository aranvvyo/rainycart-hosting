import 'server-only';
import { cacheRemember, isRedisConfigured } from './redis';

/** Public read-mostly cache TTL. Never cache private or wallet data here. */
export const PUBLIC_CACHE_TTL_SECONDS = 300;

/**
 * Caches only public, read-mostly data.
 * When Upstash Redis REST is configured (UPSTASH_REDIS_REST_URL + UPSTASH_REDIS_REST_TOKEN)
 * the value is shared between serverless instances. Otherwise the loader (database) is
 * called directly with no error and no in-memory dependency.
 */
export async function publicCache<T>(key: string, ttlSeconds: number, loader: () => Promise<T>): Promise<T> {
  const ttl = Math.max(1, Math.floor(ttlSeconds));
  if (!isRedisConfigured()) return loader();
  return cacheRemember('public', key, ttl, loader);
}

/** Invalidates the public cache namespace (products, homepage pricing). */
export async function invalidatePublicCache(): Promise<void> {
  const { bumpCacheVersion } = await import('./redis');
  await bumpCacheVersion('public');
}
