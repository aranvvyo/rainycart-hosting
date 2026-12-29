import { NextRequest } from 'next/server';
import { ok, fail } from '@/lib/http';
import { prisma } from '@/lib/prisma';
import { authenticateResellerRequest, logResellerRequest } from '@/lib/reseller';
import { roundMoney } from '@/lib/format';
import { cacheRemember } from '@/lib/redis';

export const dynamic = 'force-dynamic';

export async function GET(request: NextRequest) {
  const started = Date.now();
  const auth = await authenticateResellerRequest(request);
  if ('response' in auth) return auth.response;
  const { reseller, apiKey } = auth.context;
  const discount = Number(reseller.wholesaleDiscountPercent);
  const factor = 1 - discount / 100;

  // Reseller product pricing only depends on the active catalog and the reseller's discount tier.
  const products = await cacheRemember('catalog', `reseller-products:${discount}`, 60, async () => {
    const rows = await prisma.product.findMany({
      where: { isActive: true },
      orderBy: [{ sortOrder: 'asc' }, { createdAt: 'asc' }],
      include: { configurations: { orderBy: { sortOrder: 'asc' } }, addons: { where: { isActive: true }, orderBy: { sortOrder: 'asc' } } },
    });
    return rows.map((product) => {
      const needsConfig = product.configurations.length === 0;
      const automatedReady = product.fulfillment !== 'PTERODACTYL' || Boolean(product.pterodactylPanelId && product.pterodactylLocationId && product.pterodactylNestId && product.eggId);
      const supplierReady = product.fulfillment !== 'SUPPLIER';
      return {
        id: product.id,
        slug: product.slug,
        name: product.name,
        category: product.category,
        tagline: product.tagline,
        fulfillment: product.fulfillment,
        available: !needsConfig && automatedReady && supplierReady,
        unavailableReason: needsConfig ? 'No resource configurations exist for this product.' : !automatedReady ? 'Game server setup is not complete yet.' : !supplierReady ? 'Automated fulfilment is not configured for this product.' : null,
        locations: Array.isArray(product.locations) ? product.locations : [],
        operatingSystems: Array.isArray(product.operatingSystems) ? product.operatingSystems : [],
        configurations: product.configurations.map((config) => {
          const retail = roundMoney(Number(product.basePriceUsd) + Number(config.priceDeltaUsd));
          return { id: config.id, name: config.name, cpuCores: Number(config.cpuCores), memoryMb: config.memoryMb, diskMb: config.diskMb, bandwidthTb: config.bandwidthTb, retailMonthlyUsd: retail, wholesaleMonthlyUsd: roundMoney(retail * factor) };
        }),
        addons: product.addons.map((addon) => ({ id: addon.id, name: addon.name, description: addon.description, retailMonthlyUsd: Number(addon.priceUsd), wholesaleMonthlyUsd: roundMoney(Number(addon.priceUsd) * factor) })),
      };
    });
  });

  const data = {
    reseller: { companyName: reseller.companyName, wholesaleDiscountPercent: discount, customMarginPercent: reseller.customMarginPercent === null ? null : Number(reseller.customMarginPercent), walletBalanceUsd: Number(reseller.walletBalanceUsd), monthlyOrderLimit: reseller.monthlyOrderLimit, rateLimitPerMinute: reseller.rateLimitPerMinute },
    currency: 'USD',
    products,
  };
  await logResellerRequest(request, 200, true, reseller.id, null, started, { apiKeyId: apiKey.id, resellerId: reseller.id });
  return ok(data);
}

export async function POST() {
  return fail('Use GET /api/v1/reseller/products to list products.', 405);
}
