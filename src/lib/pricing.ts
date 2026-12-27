import { BILLING_CYCLES, type BillingCycleCode, type CurrencyCode } from './constants';
import { roundMoney } from './format';

export interface PricingProduct {
  id: string;
  slug: string;
  name: string;
  category: string;
  basePriceUsd: number;
  setupFeeUsd: number;
  billingDiscounts: Record<string, number>;
  supportedCycles?: string[];
  configurations: {
    id: string;
    name: string;
    cpuCores: number;
    memoryMb: number;
    diskMb: number;
    bandwidthTb: number;
    priceDeltaUsd: number;
    isDefault: boolean;
  }[];
  addons: { id: string; name: string; description?: string | null; priceUsd: number; isActive?: boolean }[];
}

export interface CatalogProduct extends PricingProduct {
  description: string;
  tagline: string;
  features: string[];
  locations: string[];
  operatingSystems: string[];
  specs: Record<string, string>;
  fulfillment: string;
  pterodactylReady: boolean;
  isFeatured: boolean;
  sortOrder: number;
  /** Pricing profile ids switched off for this product by an administrator. */
  disabledTiers: string[];
  /** Public URL of the uploaded product image, or null when none is set. */
  imageUrl?: string | null;
}

export interface PricingCoupon {
  code: string;
  type: 'PERCENT' | 'FIXED';
  value: number;
  minOrderUsd: number;
}

export interface PricingInput {
  product: PricingProduct;
  configurationId?: string | null;
  addonIds?: string[];
  billingCycle: BillingCycleCode;
  currency: CurrencyCode;
  rate: number;
  taxPercent?: number;
  coupon?: PricingCoupon | null;
  wholesaleDiscountPercent?: number;
  /** Resolved server-side pricing profile. The browser never supplies the multiplier. */
  tier?: { id: string; name: string; multiplier: number } | null;
}

export interface QuoteLine {
  label: string;
  detail?: string;
  baseUsd: number;
  amount: number;
}

export interface Quote {
  productId: string;
  productSlug: string;
  productName: string;
  category: string;
  configurationId: string;
  configurationName: string;
  cpuCores: number;
  memoryMb: number;
  diskMb: number;
  bandwidthTb: number;
  addonIds: string[];
  addonNames: string[];
  billingCycle: BillingCycleCode;
  months: number;
  currency: CurrencyCode;
  rate: number;
  baseMonthlyUsd: number;
  renewalBaseUsd: number;
  baseSubtotalUsd: number;
  baseDiscountUsd: number;
  baseTaxUsd: number;
  baseTotalUsd: number;
  subtotal: number;
  discount: number;
  tax: number;
  total: number;
  cycleDiscountPercent: number;
  couponCode: string | null;
  lines: QuoteLine[];
  currencyChanged?: boolean;
  tierId: string | null;
  tierName: string | null;
  tierMultiplier: number;
  originalBaseMonthlyUsd: number;
  originalSubtotal: number;
  tierSaving: number;
  tierSavingBaseUsd: number;
}

export class PricingError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'PricingError';
  }
}

export function resolveProductForPricing(product: {
  id: string;
  slug: string;
  name: string;
  category: string;
  basePriceUsd: unknown;
  setupFeeUsd: unknown;
  billingDiscounts: unknown;
  supportedCycles?: string[];
  configurations: {
    id: string;
    name: string;
    cpuCores: unknown;
    memoryMb: number;
    diskMb: number;
    bandwidthTb: number;
    priceDeltaUsd: unknown;
    isDefault: boolean;
  }[];
  addons: { id: string; name: string; description?: string | null; priceUsd: unknown; isActive: boolean }[];
}): PricingProduct {
  const discounts = (product.billingDiscounts ?? {}) as Record<string, number>;
  return {
    id: product.id,
    slug: product.slug,
    name: product.name,
    category: product.category,
    basePriceUsd: Number(product.basePriceUsd),
    setupFeeUsd: Number(product.setupFeeUsd),
    billingDiscounts: discounts,
    supportedCycles: product.supportedCycles,
    configurations: product.configurations.map((c) => ({
      id: c.id,
      name: c.name,
      cpuCores: Number(c.cpuCores),
      memoryMb: c.memoryMb,
      diskMb: c.diskMb,
      bandwidthTb: c.bandwidthTb,
      priceDeltaUsd: Number(c.priceDeltaUsd),
      isDefault: c.isDefault,
    })),
    addons: product.addons
      .filter((a) => a.isActive)
      .map((a) => ({ id: a.id, name: a.name, description: a.description ?? null, priceUsd: Number(a.priceUsd), isActive: a.isActive })),
  };
}

/** Pure pricing engine. The browser uses it for instant totals; the server recomputes every order. */
export function calculateQuote(input: PricingInput): Quote {
  const { product, billingCycle, currency, rate } = input;
  const meta = BILLING_CYCLES[billingCycle];
  const months = meta?.months;
  if (!months) throw new PricingError('Invalid billing cycle.');
  if (product.supportedCycles && product.supportedCycles.length > 0 && !product.supportedCycles.includes(billingCycle)) {
    throw new PricingError(`The ${meta.label.toLowerCase()} billing cycle is not available for this product.`);
  }
  if (!Number.isFinite(rate) || rate <= 0) throw new PricingError('Invalid currency conversion rate.');

  const config =
    product.configurations.find((c) => c.id === input.configurationId) ??
    product.configurations.find((c) => c.isDefault) ??
    product.configurations[0];
  if (!config) throw new PricingError('This product has no configuration available.');

  const activeAddons = product.addons.filter((a) => a.isActive !== false);
  const selectedAddons = activeAddons.filter((a) => (input.addonIds ?? []).includes(a.id));
  if ((input.addonIds ?? []).some((id) => !activeAddons.some((a) => a.id === id))) {
    throw new PricingError('One of the selected add-ons is not available.');
  }

  const cycleDiscountPercent = Math.min(90, Math.max(0, Number(product.billingDiscounts?.[billingCycle] ?? 0)));
  const wholesale = Math.min(90, Math.max(0, Number(input.wholesaleDiscountPercent ?? 0)));
  const baseMonthlyUsd = roundMoney(product.basePriceUsd + config.priceDeltaUsd);
  const tierMultiplier = input.tier && Number.isFinite(input.tier.multiplier) && input.tier.multiplier > 0 && input.tier.multiplier <= 5 ? input.tier.multiplier : 1;
  const originalMonthlyUsd = baseMonthlyUsd;
  const tieredMonthlyUsd = roundMoney(baseMonthlyUsd * tierMultiplier);
  const originalServiceBase = originalMonthlyUsd * months * (1 - cycleDiscountPercent / 100) * (1 - wholesale / 100);
  const serviceBase = tieredMonthlyUsd * months * (1 - cycleDiscountPercent / 100) * (1 - wholesale / 100);
  const addonsBase = selectedAddons.reduce((sum, addon) => sum + addon.priceUsd * months, 0);
  const setupUsd = product.setupFeeUsd;
  const baseSubtotalUsd = roundMoney(serviceBase + addonsBase + setupUsd);
  const tierSavingBaseUsd = roundMoney(originalServiceBase - serviceBase);
  const originalSubtotal = roundMoney(originalServiceBase + addonsBase + setupUsd) * rate;

  let baseDiscountUsd = 0;
  let couponCode: string | null = null;
  if (input.coupon) {
    const coupon = input.coupon;
    if (baseSubtotalUsd < coupon.minOrderUsd) {
      throw new PricingError(`Coupon ${coupon.code} needs a minimum order of $${coupon.minOrderUsd.toFixed(2)}.`);
    }
    baseDiscountUsd = coupon.type === 'PERCENT' ? baseSubtotalUsd * (coupon.value / 100) : coupon.value;
    baseDiscountUsd = roundMoney(Math.min(baseSubtotalUsd, Math.max(0, baseDiscountUsd)));
    couponCode = coupon.code;
  }

  const taxPercent = Math.max(0, Number(input.taxPercent ?? 0));
  const baseTaxUsd = roundMoney((baseSubtotalUsd - baseDiscountUsd) * (taxPercent / 100));
  const baseTotalUsd = roundMoney(baseSubtotalUsd - baseDiscountUsd + baseTaxUsd);

  const subtotal = roundMoney(baseSubtotalUsd * rate);
  const discount = roundMoney(baseDiscountUsd * rate);
  const tax = roundMoney(baseTaxUsd * rate);
  const total = roundMoney(subtotal - discount + tax);

  const lines: QuoteLine[] = [
    {
      label: `${product.name} — ${config.name}`,
      detail: `${BILLING_CYCLES[billingCycle].label}${cycleDiscountPercent > 0 ? ` · ${cycleDiscountPercent}% cycle discount` : ''}${wholesale > 0 ? ` · ${wholesale}% reseller discount` : ''}${input.tier ? ` · ${input.tier.name} pricing` : ''}`,
      baseUsd: roundMoney(serviceBase),
      amount: roundMoney(serviceBase * rate),
    },
    ...selectedAddons.map((addon) => ({
      label: addon.name,
      detail: `Add-on · ${meta.label}`,
      baseUsd: roundMoney(addon.priceUsd * months),
      amount: roundMoney(addon.priceUsd * months * rate),
    })),
  ];
  if (setupUsd > 0) {
    lines.push({ label: 'One-time setup fee', baseUsd: setupUsd, amount: roundMoney(setupUsd * rate) });
  }

  return {
    productId: product.id,
    productSlug: product.slug,
    productName: product.name,
    category: product.category,
    configurationId: config.id,
    configurationName: config.name,
    cpuCores: config.cpuCores,
    memoryMb: config.memoryMb,
    diskMb: config.diskMb,
    bandwidthTb: config.bandwidthTb,
    addonIds: selectedAddons.map((a) => a.id),
    addonNames: selectedAddons.map((a) => a.name),
    billingCycle,
    months,
    currency,
    rate,
    baseMonthlyUsd,
    renewalBaseUsd: roundMoney((baseMonthlyUsd * months * (1 - cycleDiscountPercent / 100) + addonsBase) * (1 - wholesale / 100)),
    baseSubtotalUsd,
    baseDiscountUsd,
    baseTaxUsd,
    baseTotalUsd,
    subtotal,
    discount,
    tax,
    total,
    cycleDiscountPercent,
    couponCode,
    lines,
    tierId: input.tier?.id ?? null,
    tierName: input.tier?.name ?? null,
    tierMultiplier,
    originalBaseMonthlyUsd: roundMoney(originalMonthlyUsd),
    originalSubtotal,
    tierSaving: roundMoney(tierSavingBaseUsd * rate),
    tierSavingBaseUsd,
  };
}
