import 'server-only';
import { getSetting } from './settings';
import { DEFAULT_PRICING_TIER_CONFIG, sanitizeTierConfig, type PricingTierConfig } from './pricing-tiers';

export const PRICING_TIER_SETTING_KEY = 'pricing.tiers';

export async function getPricingTierConfig(): Promise<PricingTierConfig> {
  const raw = await getSetting<unknown>(PRICING_TIER_SETTING_KEY, DEFAULT_PRICING_TIER_CONFIG).catch(() => null);
  return sanitizeTierConfig(raw ?? DEFAULT_PRICING_TIER_CONFIG);
}
