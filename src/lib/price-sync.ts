import { prisma } from './prisma';
import { getSetting, setSetting } from './settings';

/** Automatic supplier-cost adjustment limit. Changes outside this band wait for admin approval. */
export const PRICE_SYNC_MAX_AUTO_PERCENT = 20;

export interface PriceSyncSource {
  url: string;
  apiKey?: string | null;
}

export interface PriceSyncSettings {
  source: PriceSyncSource | null;
}

export type PriceEvaluation =
  | { action: 'reject'; reason: string }
  | { action: 'apply'; changePercent: number }
  | { action: 'queue'; changePercent: number };

/** Rejects empty, zero, negative and non-finite prices. Never returns a change for them. */
export function isUsablePrice(value: unknown): value is number {
  return typeof value === 'number' && Number.isFinite(value) && value > 0;
}

export function changePercent(oldPrice: number | null | undefined, newPrice: number): number {
  if (!isUsablePrice(newPrice)) return NaN;
  if (!isUsablePrice(oldPrice)) return 0;
  return Math.round(((newPrice - oldPrice) / oldPrice) * 10000) / 100;
}

/** Decides whether a supplier price change can be applied automatically or must be queued. */
export function evaluatePriceChange(oldPrice: number | null | undefined, proposedPrice: unknown, maxAutoPercent = PRICE_SYNC_MAX_AUTO_PERCENT): PriceEvaluation {
  if (!isUsablePrice(proposedPrice)) return { action: 'reject', reason: 'Price must be a positive number.' };
  if (oldPrice !== null && oldPrice !== undefined && !isUsablePrice(oldPrice)) return { action: 'reject', reason: 'Current price is invalid.' };
  const percent = changePercent(oldPrice ?? null, proposedPrice);
  if (Math.abs(percent) > maxAutoPercent) return { action: 'queue', changePercent: percent };
  return { action: 'apply', changePercent: percent };
}

export function sanitizePriceSyncSource(raw: unknown): PriceSyncSource | null {
  if (!raw || typeof raw !== 'object') return null;
  const row = raw as Record<string, unknown>;
  const url = typeof row.url === 'string' ? row.url.trim() : '';
  if (!/^https:\/\//i.test(url)) return null;
  const apiKey = typeof row.apiKey === 'string' && row.apiKey.trim() ? row.apiKey.trim() : null;
  return { url: url.slice(0, 500), apiKey };
}

/** Reads the admin-configured price source. There is no built-in supplier endpoint. */
export async function getPriceSyncSource(): Promise<PriceSyncSource | null> {
  const raw = await getSetting<unknown>('priceSync.source', null).catch(() => null);
  return sanitizePriceSyncSource(raw);
}

export async function setPriceSyncSource(source: PriceSyncSource | null) {
  await setSetting('priceSync.source', source ? sanitizePriceSyncSource(source) : null);
}

interface SourceEntry {
  slug: string;
  priceUsd: number;
}

/** Parses the generic configured price feed: [{ slug, priceUsd }] or { products: [...] }. */
export function parsePriceFeed(payload: unknown): { entries: SourceEntry[]; skipped: number } {
  const list = Array.isArray(payload)
    ? payload
    : payload && typeof payload === 'object' && Array.isArray((payload as { products?: unknown }).products)
      ? ((payload as { products: unknown[] }).products)
      : null;
  if (!list) return { entries: [], skipped: 0 };
  const entries: SourceEntry[] = [];
  let skipped = 0;
  for (const item of list) {
    if (!item || typeof item !== 'object') {
      skipped += 1;
      continue;
    }
    const row = item as Record<string, unknown>;
    const slug = typeof row.slug === 'string' ? row.slug.trim() : '';
    const rawPrice = typeof row.priceUsd === 'string' ? Number(row.priceUsd) : row.priceUsd;
    if (!slug || !isUsablePrice(rawPrice)) {
      skipped += 1;
      continue;
    }
    entries.push({ slug, priceUsd: Math.round(rawPrice * 100) / 100 });
  }
  return { entries, skipped };
}

export interface PriceSyncRunResult {
  status: 'SKIPPED' | 'COMPLETED' | 'FAILED';
  result: string;
  changed: number;
  queued: number;
  errors: number;
  message: string | null;
}

type FetchLike = (url: string, init?: RequestInit) => Promise<Response>;

/**
 * Runs the 24-hour supplier cost price sync.
 * With no configured source no request is made and no price changes.
 * Only Product.supplierCostUsd is touched. Customer prices (basePriceUsd) stay separate.
 */
export async function runPriceSync(options: { fetchImpl?: FetchLike; now?: Date } = {}): Promise<PriceSyncRunResult> {
  const startedAt = options.now ?? new Date();
  const source = await getPriceSyncSource();
  let outcome: PriceSyncRunResult;

  if (!source) {
    outcome = {
      status: 'SKIPPED',
      result: 'NO_SOURCE',
      changed: 0,
      queued: 0,
      errors: 0,
      message: 'No price source is configured. No prices were changed.',
    };
  } else {
    const fetchImpl = options.fetchImpl ?? fetch;
    try {
      const response = await fetchImpl(source.url, {
        method: 'GET',
        headers: {
          Accept: 'application/json',
          ...(source.apiKey ? { Authorization: `Bearer ${source.apiKey}` } : {}),
        },
        cache: 'no-store',
        signal: AbortSignal.timeout(12000),
      });
      if (!response.ok) throw new Error(`Price source returned HTTP ${response.status}.`);
      const payload = await response.json();
      const { entries } = parsePriceFeed(payload);
      let changed = 0;
      let queued = 0;
      let errors = 0;
      for (const entry of entries) {
        try {
          const product = await prisma.product.findUnique({ where: { slug: entry.slug }, select: { id: true, supplierCostUsd: true } });
          if (!product) {
            errors += 1;
            continue;
          }
          const oldPrice = product.supplierCostUsd === null ? null : Number(product.supplierCostUsd);
          const evaluation = evaluatePriceChange(oldPrice, entry.priceUsd);
          if (evaluation.action === 'reject') {
            errors += 1;
            continue;
          }
          if (evaluation.action === 'queue') {
            const existing = await prisma.priceSyncQueue.findFirst({
              where: { productId: product.id, status: 'PENDING', proposedPriceUsd: entry.priceUsd },
            });
            if (!existing) {
              await prisma.priceSyncQueue.create({
                data: {
                  productId: product.id,
                  oldPriceUsd: oldPrice,
                  proposedPriceUsd: entry.priceUsd,
                  changePercent: evaluation.changePercent,
                  source: source.url,
                },
              });
              queued += 1;
            }
            continue;
          }
          if (oldPrice === entry.priceUsd) continue;
          await prisma.$transaction([
            prisma.product.update({ where: { id: product.id }, data: { supplierCostUsd: entry.priceUsd } }),
            prisma.priceHistory.create({
              data: {
                productId: product.id,
                oldPriceUsd: oldPrice,
                newPriceUsd: entry.priceUsd,
                changePercent: evaluation.changePercent,
                source: source.url,
                reason: '24-hour supplier price sync',
              },
            }),
          ]);
          changed += 1;
        } catch {
          errors += 1;
        }
      }
      outcome = {
        status: 'COMPLETED',
        result: 'SYNCED',
        changed,
        queued,
        errors,
        message: `Checked ${entries.length} product price${entries.length === 1 ? '' : 's'}. ${changed} changed, ${queued} queued for approval, ${errors} error${errors === 1 ? '' : 's'}.`,
      };
    } catch (error) {
      outcome = {
        status: 'FAILED',
        result: 'ERROR',
        changed: 0,
        queued: 0,
        errors: 1,
        message: error instanceof Error ? error.message.slice(0, 500) : 'Price source request failed.',
      };
    }
  }

  await prisma.priceSyncRun.create({
    data: {
      status: outcome.status,
      result: outcome.result,
      changed: outcome.changed,
      queued: outcome.queued,
      errors: outcome.errors,
      message: outcome.message,
      startedAt,
      finishedAt: new Date(),
    },
  });
  await setSetting('priceSync.lastRunAt', new Date().toISOString()).catch(() => null);
  return outcome;
}

/** Applies a queued price change after admin approval and records history. */
export async function approveQueuedPrice(queueId: string, adminId: string): Promise<{ productId: string; priceUsd: number }> {
  const row = await prisma.priceSyncQueue.findUnique({ where: { id: queueId } });
  if (!row || row.status !== 'PENDING') throw new Error('This price change is not pending.');
  const product = await prisma.product.findUnique({ where: { id: row.productId }, select: { id: true, supplierCostUsd: true } });
  if (!product) throw new Error('Product no longer exists.');
  const oldPrice = product.supplierCostUsd === null ? null : Number(product.supplierCostUsd);
  const newPrice = Number(row.proposedPriceUsd);
  if (!isUsablePrice(newPrice)) throw new Error('Queued price is invalid.');
  const percent = changePercent(oldPrice, newPrice);
  await prisma.$transaction([
    prisma.product.update({ where: { id: product.id }, data: { supplierCostUsd: newPrice } }),
    prisma.priceHistory.create({
      data: { productId: product.id, oldPriceUsd: oldPrice, newPriceUsd: newPrice, changePercent: percent, source: row.source, reason: 'Approved queued supplier price change', changedById: adminId },
    }),
    prisma.priceSyncQueue.update({ where: { id: row.id }, data: { status: 'APPROVED', reviewedById: adminId, reviewedAt: new Date() } }),
  ]);
  return { productId: product.id, priceUsd: newPrice };
}

export async function rejectQueuedPrice(queueId: string, adminId: string) {
  const row = await prisma.priceSyncQueue.findUnique({ where: { id: queueId } });
  if (!row || row.status !== 'PENDING') throw new Error('This price change is not pending.');
  await prisma.priceSyncQueue.update({ where: { id: row.id }, data: { status: 'REJECTED', reviewedById: adminId, reviewedAt: new Date() } });
}

export async function getPriceHealth() {
  const [lastRun, pending, recentHistory] = await Promise.all([
    prisma.priceSyncRun.findFirst({ orderBy: { startedAt: 'desc' } }),
    prisma.priceSyncQueue.findMany({ where: { status: 'PENDING' }, orderBy: { createdAt: 'desc' }, take: 50 }),
    prisma.priceHistory.findMany({ orderBy: { createdAt: 'desc' }, take: 20 }),
  ]);
  const productIds = Array.from(new Set([...pending.map((row) => row.productId), ...recentHistory.map((row) => row.productId)]));
  const products = productIds.length
    ? await prisma.product.findMany({ where: { id: { in: productIds } }, select: { id: true, name: true, slug: true, supplierCostUsd: true, basePriceUsd: true } })
    : [];
  const byId = new Map(products.map((product) => [product.id, product]));
  const source = await getPriceSyncSource();
  return {
    source,
    lastRun,
    pending: pending.map((row) => ({ ...row, product: byId.get(row.productId) ?? null })),
    history: recentHistory.map((row) => ({ ...row, product: byId.get(row.productId) ?? null })),
  };
}
