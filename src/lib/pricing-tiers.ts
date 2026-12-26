/**
 * Customer pricing profiles (pure helpers shared by browser and server).
 *
 * Exactly five tiers exist. The admin sets the multiplier for each tier and the global
 * minimum/maximum bounds. The browser only sends a tier id; the server always resolves
 * the multiplier, checks eligibility and recomputes the final price.
 */

export const PRICING_TIER_IDS = ['starter', 'basic', 'pro', 'business', 'enterprise'] as const;
export type PricingTierId = (typeof PRICING_TIER_IDS)[number];

export interface PricingTier {
  id: PricingTierId;
  name: string;
  description: string;
  /** Multiplier applied to the base monthly service price. 1 = list price, below 1 = discount. */
  multiplier: number;
  /** Display colour (hex) used on the tier badge. */
  color: string;
  benefits: string[];
  featureLimits: string[];
  /** Eligibility: minimum paid orders, minimum lifetime spend, verified email, active reseller. */
  minOrders: number;
  minSpentUsd: number;
  requiresVerified: boolean;
  resellerOnly: boolean;
  active: boolean;
}

export interface PricingTierConfig {
  tiers: PricingTier[];
  minMultiplier: number;
  maxMultiplier: number;
}

export interface TierEligibilityContext {
  loggedIn: boolean;
  emailVerified: boolean;
  paidOrders: number;
  spentUsd: number;
  isReseller: boolean;
}

export interface TierEligibilityResult {
  eligible: boolean;
  reason: string | null;
}

export const DEFAULT_TIER_BOUNDS = { minMultiplier: 0.75, maxMultiplier: 1.25 };

export const DEFAULT_PRICING_TIERS: PricingTier[] = [
  {
    id: 'starter',
    name: 'Starter',
    description: 'Entry pricing for new customers trying Swappy Hosting.',
    multiplier: 1,
    color: '#8fb3a6',
    benefits: ['Standard list pricing', 'Access to every hosting category', 'Ticket support'],
    featureLimits: ['No extra discount', '1 service per order'],
    minOrders: 0,
    minSpentUsd: 0,
    requiresVerified: false,
    resellerOnly: false,
    active: true,
  },
  {
    id: 'basic',
    name: 'Basic',
    description: 'Small saving for customers with a verified email address.',
    multiplier: 0.96,
    color: '#5be6c2',
    benefits: ['4% off base service price', 'Priority invoice history', 'Email support'],
    featureLimits: ['Requires verified email'],
    minOrders: 0,
    minSpentUsd: 0,
    requiresVerified: true,
    resellerOnly: false,
    active: true,
  },
  {
    id: 'pro',
    name: 'Pro',
    description: 'Better pricing for customers who already run a paid service.',
    multiplier: 0.92,
    color: '#37e08a',
    benefits: ['8% off base service price', 'Pro tier badge on invoices', 'Priority ticket queue'],
    featureLimits: ['Requires at least 1 paid order'],
    minOrders: 1,
    minSpentUsd: 0,
    requiresVerified: true,
    resellerOnly: false,
    active: true,
  },
  {
    id: 'business',
    name: 'Business',
    description: 'Volume pricing for teams with several active services.',
    multiplier: 0.88,
    color: '#22c7e0',
    benefits: ['12% off base service price', 'Dedicated onboarding help', 'Higher ticket priority'],
    featureLimits: ['Requires at least 3 paid orders'],
    minOrders: 3,
    minSpentUsd: 0,
    requiresVerified: true,
    resellerOnly: false,
    active: true,
  },
  {
    id: 'enterprise',
    name: 'Enterprise',
    description: 'Best standard pricing for long-term customers and approved resellers.',
    multiplier: 0.85,
    color: '#f5c451',
    benefits: ['15% off base service price', 'Named account contact', 'Priority provisioning review'],
    featureLimits: ['Requires at least 10 paid orders or an active reseller account'],
    minOrders: 10,
    minSpentUsd: 0,
    requiresVerified: true,
    resellerOnly: false,
    active: true,
  },
];

export const DEFAULT_PRICING_TIER_CONFIG: PricingTierConfig = {
  tiers: DEFAULT_PRICING_TIERS,
  ...DEFAULT_TIER_BOUNDS,
};

function clamp(value: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, value));
}

function cleanList(value: unknown, maxItems: number, maxLength: number): string[] {
  if (!Array.isArray(value)) return [];
  return value
    .filter((item): item is string => typeof item === 'string')
    .map((item) => item.trim())
    .filter(Boolean)
    .slice(0, maxItems)
    .map((item) => item.slice(0, maxLength));
}

/** Accepts stored or submitted data and always returns exactly five safe tiers inside the bounds. */
export function sanitizeTierConfig(raw: unknown): PricingTierConfig {
  const input = (raw && typeof raw === 'object' ? raw : {}) as Partial<PricingTierConfig>;
  const minMultiplier = clamp(Number.isFinite(Number(input.minMultiplier)) ? Number(input.minMultiplier) : DEFAULT_TIER_BOUNDS.minMultiplier, 0.5, 1);
  const maxMultiplier = clamp(Number.isFinite(Number(input.maxMultiplier)) ? Number(input.maxMultiplier) : DEFAULT_TIER_BOUNDS.maxMultiplier, 1, 3);
  const submitted = Array.isArray(input.tiers) ? input.tiers : [];
  const tiers = PRICING_TIER_IDS.map((id, index) => {
    const fallback = DEFAULT_PRICING_TIERS.find((tier) => tier.id === id)!;
    const found = submitted.find((tier) => tier && typeof tier === 'object' && (tier as PricingTier).id === id) as Partial<PricingTier> | undefined;
    const rawMultiplier = Number(found?.multiplier);
    const multiplier = Number.isFinite(rawMultiplier) ? clamp(Math.round(rawMultiplier * 1000) / 1000, minMultiplier, maxMultiplier) : clamp(fallback.multiplier, minMultiplier, maxMultiplier);
    const color = typeof found?.color === 'string' && /^#[0-9a-fA-F]{6}$/.test(found.color) ? found.color : fallback.color;
    const name = typeof found?.name === 'string' && found.name.trim().length >= 2 ? found.name.trim().slice(0, 40) : fallback.name;
    const description = typeof found?.description === 'string' ? found.description.trim().slice(0, 240) : fallback.description;
    const minOrders = Number.isFinite(Number(found?.minOrders)) ? clamp(Math.floor(Number(found?.minOrders)), 0, 100000) : fallback.minOrders;
    const minSpentUsd = Number.isFinite(Number(found?.minSpentUsd)) ? clamp(Math.round(Number(found?.minSpentUsd) * 100) / 100, 0, 10_000_000) : fallback.minSpentUsd;
    return {
      id,
      name,
      description,
      multiplier,
      color,
      benefits: found?.benefits !== undefined ? cleanList(found.benefits, 8, 120) : fallback.benefits,
      featureLimits: found?.featureLimits !== undefined ? cleanList(found.featureLimits, 8, 120) : fallback.featureLimits,
      minOrders,
      minSpentUsd,
      requiresVerified: found?.requiresVerified !== undefined ? Boolean(found.requiresVerified) : fallback.requiresVerified,
      resellerOnly: found?.resellerOnly !== undefined ? Boolean(found.resellerOnly) : fallback.resellerOnly,
      active: found?.active !== undefined ? Boolean(found.active) : fallback.active,
    };
  });
  // Keep array order stable: starter → enterprise.
  return { tiers: PRICING_TIER_IDS.map((id, i) => tiers[i]), minMultiplier, maxMultiplier };
}

export function tierEligibility(tier: PricingTier, ctx: TierEligibilityContext): TierEligibilityResult {
  if (!tier.active) return { eligible: false, reason: `${tier.name} is not available right now.` };
  if (!ctx.loggedIn) {
    if (tier.requiresVerified || tier.minOrders > 0 || tier.minSpentUsd > 0 || tier.resellerOnly) {
      return { eligible: false, reason: `Sign in to use ${tier.name} pricing.` };
    }
    return { eligible: true, reason: null };
  }
  if (tier.requiresVerified && !ctx.emailVerified) {
    return { eligible: false, reason: `Verify your email to unlock ${tier.name} pricing.` };
  }
  if (tier.resellerOnly && !ctx.isReseller) {
    return { eligible: false, reason: `${tier.name} pricing is available to approved resellers only.` };
  }
  if (ctx.paidOrders < tier.minOrders) {
    const left = tier.minOrders - ctx.paidOrders;
    return { eligible: false, reason: `${tier.name} needs ${tier.minOrders} paid ${tier.minOrders === 1 ? 'order' : 'orders'} (${left} more to go).` };
  }
  if (ctx.spentUsd < tier.minSpentUsd) {
    return { eligible: false, reason: `${tier.name} needs at least $${tier.minSpentUsd.toFixed(2)} lifetime spend.` };
  }
  return { eligible: true, reason: null };
}
