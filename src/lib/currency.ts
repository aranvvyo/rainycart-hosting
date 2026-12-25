import 'server-only';
import { prisma } from './prisma';
import { CURRENCY_CODES, type CurrencyCode } from './constants';
import { roundMoney } from './format';

const RATE_SOURCE = 'https://open.er-api.com/v6/latest/USD';
const SYNC_INTERVAL_MS = 12 * 60 * 60 * 1000; // provider updates daily; 12h keeps us fresh with minimal calls

type CachedRates = { rates: Record<CurrencyCode, number>; settings: { marginPercent: number }; at: number };
const globalCache = globalThis as unknown as { rcRatesCache?: CachedRates };

export async function getCurrencySettings() {
  return prisma.currencySettings.upsert({
    where: { id: 1 },
    create: { id: 1, baseCurrency: 'USD', marginPercent: 2, autoSync: true },
    update: {},
  });
}

export async function syncRates(force = false): Promise<{ synced: boolean; error?: string }> {
  const settings = await getCurrencySettings();
  const existing = await prisma.currencyRate.findMany();
  const age = settings.lastSyncedAt ? Date.now() - settings.lastSyncedAt.getTime() : Infinity;
  if (!force && existing.length >= CURRENCY_CODES.length && age < SYNC_INTERVAL_MS) {
    return { synced: false };
  }
  if (!force && !settings.autoSync && existing.length >= CURRENCY_CODES.length) {
    return { synced: false };
  }
  try {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 8000);
    const response = await fetch(RATE_SOURCE, {
      cache: 'no-store',
      signal: controller.signal,
      headers: { Accept: 'application/json', 'User-Agent': 'RainyCartHosting/1.0' },
    });
    clearTimeout(timer);
    if (!response.ok) throw new Error(`Exchange-rate provider returned HTTP ${response.status}`);
    const body = (await response.json()) as {
      result?: string;
      rates?: Record<string, number>;
      time_last_update_unix?: number;
    };
    if (body.result !== 'success' || !body.rates) throw new Error('Exchange-rate provider returned an invalid response.');
    const providerUpdatedAt = body.time_last_update_unix ? new Date(body.time_last_update_unix * 1000) : new Date();
    await prisma.$transaction(async (tx) => {
      for (const currency of CURRENCY_CODES) {
        const rate = currency === 'USD' ? 1 : Number(body.rates?.[currency]);
        if (!Number.isFinite(rate) || rate <= 0) throw new Error(`Missing ${currency} rate from provider.`);
        const current = existing.find((r) => r.currency === currency);
        if (current?.manualOverride) {
          await tx.currencyRate.update({ where: { currency }, data: { fetchedAt: new Date() } });
          continue;
        }
        await tx.currencyRate.upsert({
          where: { currency },
          create: { currency, rateFromUsd: rate, source: 'AUTO', manualOverride: false, providerUpdatedAt },
          update: { rateFromUsd: rate, source: 'AUTO', manualOverride: false, providerUpdatedAt, fetchedAt: new Date() },
        });
      }
      await tx.currencySettings.update({
        where: { id: 1 },
        data: { lastSyncedAt: new Date(), lastSyncError: null },
      });
    });
    globalCache.rcRatesCache = undefined;
    return { synced: true };
  } catch (error) {
    const message = error instanceof Error ? error.message : 'Exchange-rate sync failed';
    await prisma.currencySettings.update({ where: { id: 1 }, data: { lastSyncError: message } }).catch(() => null);
    if (existing.length >= CURRENCY_CODES.length) return { synced: false, error: message };
    throw new Error(`Exchange rates are not available yet: ${message}`);
  }
}

/**
 * Effective display rates: 1 USD = rate units of currency.
 * Manual overrides are final. Automatic rates include the admin margin.
 */
export async function getEffectiveRates(): Promise<{
  rates: Record<CurrencyCode, number>;
  marginPercent: number;
  fetchedAt: string | null;
}> {
  const cached = globalCache.rcRatesCache;
  if (cached && Date.now() - cached.at < 60_000) {
    return { rates: cached.rates, marginPercent: cached.settings.marginPercent, fetchedAt: new Date(cached.at).toISOString() };
  }
  let rows = await prisma.currencyRate.findMany();
  if (rows.length < CURRENCY_CODES.length) {
    await syncRates(false);
    rows = await prisma.currencyRate.findMany();
  } else {
    const settings = await getCurrencySettings();
    const age = settings.lastSyncedAt ? Date.now() - settings.lastSyncedAt.getTime() : Infinity;
    if (settings.autoSync && age > SYNC_INTERVAL_MS) {
      // Refresh in the background path; failures keep stale rates instead of breaking the storefront.
      await syncRates(false).catch(() => null);
      rows = await prisma.currencyRate.findMany();
    }
  }
  if (rows.length < CURRENCY_CODES.length) throw new Error('Exchange rates are not configured.');
  const settings = await getCurrencySettings();
  const margin = Number(settings.marginPercent);
  const rates = {} as Record<CurrencyCode, number>;
  for (const currency of CURRENCY_CODES) {
    const row = rows.find((r) => r.currency === currency);
    if (!row) throw new Error(`Missing rate for ${currency}`);
    const raw = Number(row.rateFromUsd);
    if (currency === 'USD') {
      rates[currency] = 1;
    } else if (row.manualOverride) {
      rates[currency] = raw;
    } else {
      const rowMargin = row.marginPercent === null ? margin : Number(row.marginPercent);
      rates[currency] = raw * (1 + rowMargin / 100);
    }
  }
  globalCache.rcRatesCache = {
    rates,
    settings: { marginPercent: margin },
    at: Date.now(),
  };
  return { rates, marginPercent: margin, fetchedAt: settings.lastSyncedAt?.toISOString() ?? null };
}

export async function getEffectiveRate(currency: CurrencyCode): Promise<number> {
  const { rates } = await getEffectiveRates();
  return rates[currency];
}

export function convertFromUsd(amountUsd: number, rate: number): number {
  return roundMoney(amountUsd * rate);
}

export function clearRatesCache() {
  globalCache.rcRatesCache = undefined;
}
