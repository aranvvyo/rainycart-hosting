import 'server-only';
import { prisma } from './prisma';
import type { PanelOption, ProductAdminRow, SupplierOption } from '@/components/admin/products-admin';

function stringArray(value: unknown): string[] {
  return Array.isArray(value) ? value.filter((item): item is string => typeof item === 'string') : [];
}

type ProductWithRelations = Awaited<ReturnType<typeof queryProducts>>[number];

function queryProducts(where?: { category?: { in: string[] } }) {
  return prisma.product.findMany({
    where: where as never,
    orderBy: [{ sortOrder: 'asc' }, { createdAt: 'asc' }],
    omit: { imageData: true },
    include: { configurations: { orderBy: { sortOrder: 'asc' } }, addons: { orderBy: { sortOrder: 'asc' } } },
  });
}

function serializeProduct(product: ProductWithRelations): ProductAdminRow {
  return {
    id: product.id,
    slug: product.slug,
    name: product.name,
    category: product.category,
    tagline: product.tagline,
    description: product.description,
    basePriceUsd: Number(product.basePriceUsd),
    setupFeeUsd: Number(product.setupFeeUsd),
    fulfillment: product.fulfillment,
    supplierId: product.supplierId,
    supplierCostUsd: product.supplierCostUsd === null ? null : Number(product.supplierCostUsd),
    resellerPriceUsd: product.resellerPriceUsd === null ? null : Number(product.resellerPriceUsd),
    regionalPricing: (product.regionalPricing && typeof product.regionalPricing === 'object' && !Array.isArray(product.regionalPricing) ? product.regionalPricing : {}) as Record<string, number>,
    pterodactylPanelId: product.pterodactylPanelId,
    pterodactylLocationId: product.pterodactylLocationId,
    pterodactylNestId: product.pterodactylNestId,
    eggId: product.eggId,
    locations: stringArray(product.locations),
    operatingSystems: stringArray(product.operatingSystems),
    features: stringArray(product.features),
    isActive: product.isActive,
    isFeatured: product.isFeatured,
    sortOrder: product.sortOrder,
    imageUrl: product.imageUpdatedAt ? `/api/products/${product.slug}/image?v=${product.imageUpdatedAt.getTime()}` : null,
    disabledTiers: stringArray(product.disabledTiers),
    configurations: product.configurations.map((config) => ({
      id: config.id, name: config.name, cpuCores: Number(config.cpuCores), memoryMb: config.memoryMb, diskMb: config.diskMb, bandwidthTb: config.bandwidthTb, priceDeltaUsd: Number(config.priceDeltaUsd), isDefault: config.isDefault,
    })),
    addons: product.addons.map((addon) => ({ id: addon.id, name: addon.name, description: addon.description, priceUsd: Number(addon.priceUsd), isActive: addon.isActive })),
  };
}

export async function loadAdminProducts(categories?: string[]): Promise<ProductAdminRow[]> {
  const products = await queryProducts(categories ? { category: { in: categories } } : undefined);
  return products.map(serializeProduct);
}

export async function loadAdminProduct(id: string): Promise<ProductAdminRow | null> {
  const product = await prisma.product.findUnique({
    where: { id },
    omit: { imageData: true },
    include: { configurations: { orderBy: { sortOrder: 'asc' } }, addons: { orderBy: { sortOrder: 'asc' } } },
  });
  if (!product) return null;
  const found = (await queryProducts()).find((row) => row.id === product.id) ?? product;
  return serializeProduct(found);
}

export async function loadPanelOptions(): Promise<PanelOption[]> {
  const panels = await prisma.pterodactylPanel.findMany({ orderBy: { createdAt: 'asc' } });
  return panels.map((panel) => {
    const locationsRaw = Array.isArray(panel.locationsJson) ? (panel.locationsJson as { id?: number; short?: string; long?: string }[]) : [];
    const nestsRaw = Array.isArray(panel.nestsJson) ? (panel.nestsJson as { id?: number; name?: string; eggs?: { id?: number; name?: string }[] }[]) : [];
    return {
      id: panel.id,
      name: panel.name,
      baseUrl: panel.baseUrl,
      locations: locationsRaw.filter((location) => typeof location.id === 'number').map((location) => ({ id: location.id as number, short: location.short ?? `Location ${location.id}`, long: location.long ?? '' })),
      nests: nestsRaw.filter((nest) => typeof nest.id === 'number').map((nest) => ({ id: nest.id as number, name: nest.name ?? `Nest ${nest.id}`, eggs: (Array.isArray(nest.eggs) ? nest.eggs : []).filter((egg) => typeof egg.id === 'number').map((egg) => ({ id: egg.id as number, name: egg.name ?? `Egg ${egg.id}` })) })),
    };
  });
}

export async function loadSupplierOptions(): Promise<SupplierOption[]> {
  const suppliers = await prisma.supplier.findMany({ orderBy: { name: 'asc' }, select: { id: true, name: true } });
  return suppliers;
}
