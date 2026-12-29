import 'server-only';
import { prisma } from './prisma';
import { resolveProductForPricing, type CatalogProduct } from './pricing';
import { bumpCacheVersion, cacheRemember } from './redis';
import { customerSafeCopy } from './soulixer-ops';

const CATALOG_TTL_SECONDS = Number(process.env.CATALOG_CACHE_TTL_SECONDS) > 0 ? Number(process.env.CATALOG_CACHE_TTL_SECONDS) : 60;

/** Invalidates every catalog/settings cache key immediately (products, testimonials). */
export async function invalidateCatalogCache(): Promise<void> {
  await Promise.all([bumpCacheVersion('catalog'), bumpCacheVersion('settings')]);
}

const productInclude = {
  configurations: { orderBy: { sortOrder: 'asc' as const } },
  addons: { where: { isActive: true }, orderBy: { sortOrder: 'asc' as const } },
};

type ProductRow = Awaited<ReturnType<typeof prisma.product.findFirst<{ include: typeof productInclude }>>>;

export function toCatalogProduct(product: NonNullable<ProductRow>): CatalogProduct {
  const pricing = resolveProductForPricing(product);
  const features = Array.isArray(product.features) ? (product.features as string[]) : [];
  const locations = Array.isArray(product.locations) ? (product.locations as string[]) : [];
  const operatingSystems = Array.isArray(product.operatingSystems) ? (product.operatingSystems as string[]) : [];
  const specs = (product.specs ?? {}) as Record<string, string>;
  return {
    ...pricing,
    description: customerSafeCopy(product.description),
    tagline: customerSafeCopy(product.tagline),
    features: features.map(customerSafeCopy).filter(Boolean),
    locations: locations.map(customerSafeCopy).filter(Boolean),
    operatingSystems: operatingSystems.map(customerSafeCopy).filter(Boolean),
    specs: Object.fromEntries(Object.entries(specs).map(([key, value]) => [key, customerSafeCopy(String(value))])),
    fulfillment: product.fulfillment === 'PTERODACTYL' ? 'AUTOMATED' : product.fulfillment,
    addons: pricing.addons.map((addon) => ({ ...addon, name: customerSafeCopy(addon.name), description: addon.description ? customerSafeCopy(addon.description) : null })),
    automatedReady:
      product.fulfillment !== 'PTERODACTYL' ||
      Boolean(product.pterodactylPanelId && product.eggId && product.pterodactylLocationId !== null),
    isFeatured: product.isFeatured,
    sortOrder: product.sortOrder,
    disabledTiers: Array.isArray(product.disabledTiers) ? product.disabledTiers.filter((id): id is string => typeof id === 'string') : [],
    imageUrl: product.imageUpdatedAt ? `/api/products/${product.slug}/image?v=${product.imageUpdatedAt.getTime()}` : null,
  };
}

export async function getCatalogProducts(options: { activeOnly?: boolean } = {}): Promise<CatalogProduct[]> {
  const activeOnly = options.activeOnly !== false;
  return cacheRemember('catalog', activeOnly ? 'products:active' : 'products:all', CATALOG_TTL_SECONDS, async () => {
    const products = await prisma.product.findMany({
      where: activeOnly ? { isActive: true } : {},
      include: productInclude,
      orderBy: [{ sortOrder: 'asc' }, { createdAt: 'asc' }],
    });
    return products.map(toCatalogProduct);
  });
}

export async function getCatalogProductBySlug(slug: string): Promise<CatalogProduct | null> {
  return cacheRemember('catalog', `product:${slug}`, CATALOG_TTL_SECONDS, async () => {
    const product = await prisma.product.findFirst({ where: { slug, isActive: true }, include: productInclude });
    return product ? toCatalogProduct(product) : null;
  });
}

export async function getStorefrontSummary() {
  return cacheRemember('catalog', 'storefront-summary', CATALOG_TTL_SECONDS, buildStorefrontSummary);
}

async function buildStorefrontSummary() {
  const products = await getCatalogProducts();
  const uniqueLocations = new Set<string>();
  let planVariants = 0;
  let gameTypes = 0;
  for (const product of products) {
    product.locations.forEach((location) => uniqueLocations.add(location));
    planVariants += product.configurations.length;
    if (product.category === 'MINECRAFT' || product.category === 'GAME_SERVER') {
      gameTypes += product.operatingSystems.length;
    }
  }
  return {
    productCount: products.length,
    locationCount: uniqueLocations.size,
    locations: Array.from(uniqueLocations),
    planVariants,
    gameTypes,
    currencyCount: 5,
    featured: products.filter((product) => product.isFeatured).slice(0, 3),
  };
}

export interface Testimonial {
  quote: string;
  name: string;
  role: string;
}

/** Real testimonials only: managed from Admin → Settings. No fabricated quotes are rendered. */
export async function getTestimonials(): Promise<Testimonial[]> {
  return cacheRemember('settings', 'testimonials', 300, async () => {
    const row = await prisma.settings.findUnique({ where: { key: 'testimonials' } });
    const value = row?.value;
    if (!Array.isArray(value)) return [];
    const list = value as unknown[];
    return list
      .filter((item): item is Testimonial => {
        if (!item || typeof item !== 'object') return false;
        const candidate = item as Record<string, unknown>;
        return typeof candidate.quote === 'string' && typeof candidate.name === 'string' && typeof candidate.role === 'string';
      })
      .slice(0, 6);
  });
}
