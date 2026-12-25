import { CURRENCIES, type CurrencyCode } from './constants';

export function formatMoney(
  amount: number | string,
  currency: CurrencyCode = 'USD',
  options: { compact?: boolean; decimals?: number } = {}
): string {
  const value = typeof amount === 'string' ? Number(amount) : amount;
  const meta = CURRENCIES[currency] ?? CURRENCIES.USD;
  const decimals = options.decimals ?? (Math.abs(value) >= 1000 && Number.isInteger(value) ? 0 : meta.decimals);
  try {
    return new Intl.NumberFormat(meta.locale, {
      style: 'currency',
      currency,
      minimumFractionDigits: decimals,
      maximumFractionDigits: decimals,
      notation: options.compact ? 'compact' : 'standard',
    }).format(Number.isFinite(value) ? value : 0);
  } catch {
    return `${meta.symbol}${value.toFixed(decimals)}`;
  }
}

export function formatUsd(amount: number | string, decimals = 2): string {
  return formatMoney(amount, 'USD', { decimals });
}

export function roundMoney(value: number): number {
  return Math.round((value + Number.EPSILON) * 100) / 100;
}

export function formatDate(date: Date | string | null | undefined, options?: Intl.DateTimeFormatOptions): string {
  if (!date) return '—';
  const d = typeof date === 'string' ? new Date(date) : date;
  if (Number.isNaN(d.getTime())) return '—';
  return new Intl.DateTimeFormat('en-GB', options ?? { day: '2-digit', month: 'short', year: 'numeric' }).format(d);
}

export function formatDateTime(date: Date | string | null | undefined): string {
  if (!date) return '—';
  const d = typeof date === 'string' ? new Date(date) : date;
  if (Number.isNaN(d.getTime())) return '—';
  return new Intl.DateTimeFormat('en-GB', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  }).format(d);
}

export function relativeTime(date: Date | string | null | undefined): string {
  if (!date) return '—';
  const d = typeof date === 'string' ? new Date(date) : date;
  const diff = Date.now() - d.getTime();
  const abs = Math.abs(diff);
  const units: [Intl.RelativeTimeFormatUnit, number][] = [
    ['year', 31536000000],
    ['month', 2592000000],
    ['day', 86400000],
    ['hour', 3600000],
    ['minute', 60000],
  ];
  const rtf = new Intl.RelativeTimeFormat('en', { numeric: 'auto' });
  for (const [unit, ms] of units) {
    if (abs >= ms) return rtf.format(Math.round((diff < 0 ? -1 : 1) * Math.round(abs / ms)), unit);
  }
  return 'just now';
}

export function bytesToGb(bytes: number): number {
  return bytes / 1024 ** 3;
}

export function mbToGb(mb: number): number {
  return mb / 1024;
}

export function addMonths(date: Date, months: number): Date {
  const result = new Date(date);
  const day = result.getUTCDate();
  result.setUTCDate(1);
  result.setUTCMonth(result.getUTCMonth() + months);
  const lastDay = new Date(Date.UTC(result.getUTCFullYear(), result.getUTCMonth() + 1, 0)).getUTCDate();
  result.setUTCDate(Math.min(day, lastDay));
  return result;
}

export function titleCase(value: string): string {
  return value
    .toLowerCase()
    .replace(/_/g, ' ')
    .replace(/\b\w/g, (c) => c.toUpperCase());
}

export function maskIp(ip: string | null | undefined): string {
  if (!ip) return '—';
  const parts = ip.split('.');
  if (parts.length === 4) return `${parts[0]}.${parts[1]}.${parts[2]}.•••`;
  return ip;
}

/** Adds a billing cycle duration to a date (supports hourly/daily and calendar months). */
export function addCycleDuration(date: Date, cycle: 'HOURLY' | 'DAILY' | 'MONTHLY' | 'QUARTERLY' | 'SEMIANNUAL' | 'ANNUAL', count = 1): Date {
  if (cycle === 'HOURLY') return new Date(date.getTime() + count * 3600000);
  if (cycle === 'DAILY') return new Date(date.getTime() + count * 86400000);
  const months = cycle === 'MONTHLY' ? 1 : cycle === 'QUARTERLY' ? 3 : cycle === 'SEMIANNUAL' ? 6 : 12;
  return addMonths(date, months * count);
}
