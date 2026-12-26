import { prisma } from './prisma';
import { decryptSecret, encryptSecret } from './crypto';
import { bumpCacheVersion } from './redis';

export async function getSetting<T>(key: string, fallback: T): Promise<T> {
  const row = await prisma.settings.findUnique({ where: { key } });
  if (!row) return fallback;
  return row.value as T;
}

export async function setSetting(key: string, value: unknown) {
  await prisma.settings.upsert({
    where: { key },
    create: { key, value: value as object },
    update: { value: value as object },
  });
  // Settings feed cached public data (testimonials, tax, checkout notice). Bump the version.
  await bumpCacheVersion('settings').catch(() => null);
}

export async function getTaxPercent(): Promise<number> {
  const value = await getSetting<number>('taxPercent', 0);
  return Number.isFinite(value) && value >= 0 ? Number(value) : 0;
}

export async function getFamGatewayConfig(): Promise<{ enabled: boolean; apiKey: string | null; configured: boolean }> {
  const enabled = await getSetting<boolean>('famgateway.enabled', false);
  const encrypted = await getSetting<string>('famgateway.apiKeyEncrypted', '');
  let apiKey: string | null = null;
  if (encrypted) {
    try {
      apiKey = decryptSecret(encrypted);
    } catch {
      apiKey = null;
    }
  }
  return { enabled: Boolean(enabled), apiKey, configured: Boolean(apiKey) };
}

export async function setFamGatewayConfig(input: { enabled?: boolean; apiKey?: string | null }) {
  if (input.enabled !== undefined) await setSetting('famgateway.enabled', Boolean(input.enabled));
  if (input.apiKey !== undefined) {
    await setSetting('famgateway.apiKeyEncrypted', input.apiKey ? encryptSecret(input.apiKey.trim()) : '');
  }
}

export async function getNowPaymentsConfig(): Promise<{
  enabled: boolean;
  apiKey: string | null;
  ipnSecret: string | null;
  configured: boolean;
}> {
  const enabled = await getSetting<boolean>('nowpayments.enabled', false);
  const apiKeyEnc = await getSetting<string>('nowpayments.apiKeyEncrypted', '');
  const ipnEnc = await getSetting<string>('nowpayments.ipnSecretEncrypted', '');
  let apiKey: string | null = null;
  let ipnSecret: string | null = null;
  try {
    if (apiKeyEnc) apiKey = decryptSecret(apiKeyEnc);
  } catch {
    apiKey = null;
  }
  try {
    if (ipnEnc) ipnSecret = decryptSecret(ipnEnc);
  } catch {
    ipnSecret = null;
  }
  return { enabled: Boolean(enabled), apiKey, ipnSecret, configured: Boolean(apiKey && ipnSecret) };
}

export async function setNowPaymentsConfig(input: { enabled?: boolean; apiKey?: string | null; ipnSecret?: string | null }) {
  if (input.enabled !== undefined) await setSetting('nowpayments.enabled', Boolean(input.enabled));
  if (input.apiKey !== undefined) {
    await setSetting('nowpayments.apiKeyEncrypted', input.apiKey ? encryptSecret(input.apiKey.trim()) : '');
  }
  if (input.ipnSecret !== undefined) {
    await setSetting('nowpayments.ipnSecretEncrypted', input.ipnSecret ? encryptSecret(input.ipnSecret.trim()) : '');
  }
}
