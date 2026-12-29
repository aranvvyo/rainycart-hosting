import { NextRequest } from 'next/server';
import { fail, ok } from '@/lib/http';
import { prisma } from '@/lib/prisma';
import { authenticateResellerRequest, logResellerRequest } from '@/lib/reseller';
import { roundMoney } from '@/lib/format';

export const dynamic = 'force-dynamic';

export async function GET(request: NextRequest, context: { params: Promise<{ slug: string }> }) {
  const started = Date.now();
  const auth = await authenticateResellerRequest(request, 'read');
  if ('response' in auth) return auth.response;
  const { reseller, apiKey } = auth.context;
  const meta = { apiKeyId: apiKey.id, resellerId: reseller.id };
  const { slug } = await context.params;
  const product = await prisma.product.findFirst({
    where: { slug, isActive: true },
    include: { configurations: { orderBy: { sortOrder: 'asc' } }, addons: { where: { isActive: true }, orderBy: { sortOrder: 'asc' } } },
  });
  if (!product) {
    await logResellerRequest(request, 404, false, reseller.id, 'Product not found.', started, meta);
    return fail('Product not found.', 404);
  }
  const discount = Number(reseller.wholesaleDiscountPercent);
  const factor = 1 - discount / 100;
  const needsConfig = product.configurations.length === 0;
  const automatedReady = product.fulfillment !== 'PTERODACTYL' || Boolean(product.pterodactylPanelId && product.pterodactylLocationId && product.pterodactylNestId && product.eggId);
  const supplierReady = product.fulfillment !== 'SUPPLIER';
  const data = {
    reseller: { wholesaleDiscountPercent: discount, walletBalanceUsd: Number(reseller.walletBalanceUsd), rateLimitPerMinute: reseller.rateLimitPerMinute },
    product: {
      id: product.id,
      slug: product.slug,
      name: product.name,
      category: product.category,
      tagline: product.tagline,
      description: product.description,
      fulfillment: product.fulfillment,
      available: !needsConfig && automatedReady && supplierReady,
      unavailableReason: needsConfig ? 'No resource configurations exist for this product.' : !automatedReady ? 'Game server setup is not complete yet.' : !supplierReady ? 'Automated fulfilment is not configured for this product.' : null,
      supportedCycles: product.supportedCycles,
      billingDiscounts: product.billingDiscounts,
      locations: Array.isArray(product.locations) ? product.locations : [],
      operatingSystems: Array.isArray(product.operatingSystems) ? product.operatingSystems : [],
      configurations: product.configurations.map((config) => {
        const retail = roundMoney(Number(product.basePriceUsd) + Number(config.priceDeltaUsd));
        return {
          id: config.id,
          name: config.name,
          cpuCores: Number(config.cpuCores),
          memoryMb: config.memoryMb,
          diskMb: config.diskMb,
          bandwidthTb: config.bandwidthTb,
          retailMonthlyUsd: retail,
          wholesaleMonthlyUsd: roundMoney(retail * factor),
          wholesaleHourlyUsd: roundMoney((retail / 730) * factor),
          wholesaleDailyUsd: roundMoney((retail / 30) * factor),
        };
      }),
      addons: product.addons.map((addon) => ({
        id: addon.id,
        name: addon.name,
        description: addon.description,
        retailMonthlyUsd: Number(addon.priceUsd),
        wholesaleMonthlyUsd: roundMoney(Number(addon.priceUsd) * factor),
      })),
    },
  };
  await logResellerRequest(request, 200, true, product.id, null, started, meta);
  return ok(data);
}
