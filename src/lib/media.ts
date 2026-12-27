/**
 * Pure upload and profile helpers shared by API routes, admin pages and tests.
 * No database or network access.
 */

export const MAX_IMAGE_BYTES = 2 * 1024 * 1024;
export type SafeImageMime = 'image/jpeg' | 'image/png' | 'image/webp';

/** Detects the real image type from magic bytes. The declared Content-Type is never trusted. */
export function detectImageMime(bytes: Uint8Array): SafeImageMime | null {
  if (bytes.length >= 3 && bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff) return 'image/jpeg';
  if (
    bytes.length >= 8 &&
    bytes[0] === 0x89 &&
    bytes[1] === 0x50 &&
    bytes[2] === 0x4e &&
    bytes[3] === 0x47 &&
    bytes[4] === 0x0d &&
    bytes[5] === 0x0a &&
    bytes[6] === 0x1a &&
    bytes[7] === 0x0a
  ) {
    return 'image/png';
  }
  if (
    bytes.length >= 12 &&
    bytes[0] === 0x52 &&
    bytes[1] === 0x49 &&
    bytes[2] === 0x46 &&
    bytes[3] === 0x46 &&
    bytes[8] === 0x57 &&
    bytes[9] === 0x45 &&
    bytes[10] === 0x42 &&
    bytes[11] === 0x50
  ) {
    return 'image/webp';
  }
  return null;
}

export interface ImageValidationResult {
  ok: boolean;
  mime?: SafeImageMime;
  error?: string;
}

export function validateImageBytes(bytes: Uint8Array, maxBytes = MAX_IMAGE_BYTES): ImageValidationResult {
  if (!bytes.length) return { ok: false, error: 'The selected file is empty.' };
  if (bytes.length > maxBytes) return { ok: false, error: `Images must be ${Math.round(maxBytes / (1024 * 1024))} MB or smaller.` };
  const mime = detectImageMime(bytes);
  if (!mime) return { ok: false, error: 'Only JPEG, PNG and WebP images are accepted.' };
  return { ok: true, mime };
}

/** Common IANA time zones offered in the profile form. Unknown values fall back to UTC. */
export const COMMON_TIMEZONES = [
  'UTC',
  'Asia/Kolkata',
  'Asia/Dubai',
  'Asia/Karachi',
  'Asia/Dhaka',
  'Asia/Singapore',
  'Asia/Tokyo',
  'Europe/London',
  'Europe/Berlin',
  'Europe/Paris',
  'America/New_York',
  'America/Chicago',
  'America/Los_Angeles',
  'America/Toronto',
  'Australia/Sydney',
] as const;

export function isValidTimezone(value: unknown): value is string {
  if (typeof value !== 'string' || value.length < 1 || value.length > 64) return false;
  if (!/^[A-Za-z0-9_+\-/]+$/.test(value)) return false;
  try {
    new Intl.DateTimeFormat('en-GB', { timeZone: value }).format(new Date());
    return true;
  } catch {
    return false;
  }
}

export function sanitizeTimezone(value: unknown): string {
  return isValidTimezone(value) ? value : 'UTC';
}

/** Returns the tier ids that an administrator has switched off for one product. */
export function productDisabledTiers(value: unknown): string[] {
  if (!Array.isArray(value)) return [];
  return value.filter((item): item is string => typeof item === 'string' && item.length > 0 && item.length <= 40).slice(0, 10);
}

export function isTierDisabledForProduct(disabledTiers: unknown, tierId: string | null | undefined): boolean {
  if (!tierId) return false;
  return productDisabledTiers(disabledTiers).includes(tierId);
}
