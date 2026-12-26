import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  DEFAULT_PRICING_TIERS,
  PRICING_TIER_IDS,
  sanitizeTierConfig,
  tierEligibility,
  type PricingTierConfig,
} from '../src/lib/pricing-tiers';
import { sanitizeHomepageContent, DEFAULT_HOMEPAGE } from '../src/lib/homepage';
import { calculateQuote, type PricingProduct } from '../src/lib/pricing';

const product: PricingProduct = {
  id: 'p1',
  slug: 'vps-1',
  name: 'VPS 1',
  category: 'LINUX_VPS',
  basePriceUsd: 20,
  setupFeeUsd: 0,
  billingDiscounts: {},
  supportedCycles: ['MONTHLY', 'QUARTERLY', 'ANNUAL'],
  configurations: [{ id: 'c1', name: 'Standard', cpuCores: 2, memoryMb: 2048, diskMb: 40000, bandwidthTb: 2, priceDeltaUsd: 0, isDefault: true }],
  addons: [],
};

function quoteWithTier(multiplier: number) {
  return calculateQuote({
    product,
    configurationId: 'c1',
    billingCycle: 'MONTHLY',
    currency: 'USD',
    rate: 1,
    tier: { id: 'pro', name: 'Pro', multiplier },
  });
}

test('pricing tiers: always exactly five tiers in fixed order', () => {
  const config = sanitizeTierConfig({});
  assert.equal(config.tiers.length, 5);
  assert.deepEqual(config.tiers.map((tier) => tier.id), [...PRICING_TIER_IDS]);
  assert.deepEqual(config.tiers.map((tier) => tier.name), ['Starter', 'Basic', 'Pro', 'Business', 'Enterprise']);
});

test('pricing tiers: submitted multipliers are clamped inside admin bounds', () => {
  const tiers = DEFAULT_PRICING_TIERS.map((tier) => ({ ...tier, multiplier: tier.id === 'enterprise' ? 0.1 : 9 }));
  const config = sanitizeTierConfig({ minMultiplier: 0.8, maxMultiplier: 1.2, tiers });
  for (const tier of config.tiers) {
    assert.ok(tier.multiplier >= 0.8 && tier.multiplier <= 1.2, `${tier.id} out of bounds: ${tier.multiplier}`);
  }
});

test('pricing tiers: eligibility requires verification, order count and reseller status', () => {
  const [starter, basic, pro, business, enterprise] = DEFAULT_PRICING_TIERS;
  const guest = { loggedIn: false, emailVerified: false, paidOrders: 0, spentUsd: 0, isReseller: false };
  assert.equal(tierEligibility(starter, guest).eligible, true);
  assert.equal(tierEligibility(basic, guest).eligible, false);
  assert.equal(tierEligibility(pro, { loggedIn: true, emailVerified: false, paidOrders: 0, spentUsd: 0, isReseller: false }).eligible, false);
  assert.equal(tierEligibility(pro, { loggedIn: true, emailVerified: true, paidOrders: 1, spentUsd: 0, isReseller: false }).eligible, true);
  assert.equal(tierEligibility(business, { loggedIn: true, emailVerified: true, paidOrders: 2, spentUsd: 0, isReseller: false }).eligible, false);
  assert.equal(tierEligibility(enterprise, { loggedIn: true, emailVerified: true, paidOrders: 0, spentUsd: 0, isReseller: true }).eligible, false);
  assert.equal(tierEligibility(enterprise, { loggedIn: true, emailVerified: true, paidOrders: 10, spentUsd: 0, isReseller: false }).eligible, true);
  const inactive = sanitizeTierConfig({ tiers: DEFAULT_PRICING_TIERS.map((tier) => (tier.id === 'starter' ? { ...tier, active: false } : tier)) });
  assert.equal(tierEligibility(inactive.tiers[0], guest).eligible, false);
});

test('pricing tiers: multiplier changes the server quote and records the saving', () => {
  const full = quoteWithTier(1);
  const discounted = quoteWithTier(0.9);
  assert.equal(full.baseTotalUsd, 20);
  assert.equal(full.tierSaving, 0);
  assert.equal(discounted.baseTotalUsd, 18);
  assert.equal(discounted.tierSaving, 2);
  assert.equal(discounted.originalSubtotal, 20);
  assert.equal(discounted.tierName, 'Pro');
  assert.equal(discounted.tierMultiplier, 0.9);
  // Above-list multiplier is applied as a price adjustment, never ignored.
  const premium = quoteWithTier(1.1);
  assert.equal(premium.baseTotalUsd, 22);
  assert.equal(premium.tierSaving, -2);
});

test('homepage content: unsafe links fall back and empty hero copy uses defaults', () => {
  const clean = sanitizeHomepageContent({
    heroTitle: '  New title  ',
    primaryCtaHref: 'javascript:alert(1)',
    secondaryCtaHref: '//evil.example',
    announcementHref: 'https://example.com/news',
    contactEmail: 'billing@example.com',
  });
  assert.equal(clean.heroTitle, 'New title');
  assert.equal(clean.primaryCtaHref, DEFAULT_HOMEPAGE.primaryCtaHref);
  assert.equal(clean.secondaryCtaHref, DEFAULT_HOMEPAGE.secondaryCtaHref);
  assert.equal(clean.announcementHref, 'https://example.com/news');
  const empty = sanitizeHomepageContent({ heroDescription: '', heroHighlight: '' });
  assert.equal(empty.heroDescription, DEFAULT_HOMEPAGE.heroDescription);
  assert.equal(empty.heroHighlight, DEFAULT_HOMEPAGE.heroHighlight);
});

// Compile-time guard: the config type stays five-tier.
const _check: PricingTierConfig = sanitizeTierConfig({});
void _check;
