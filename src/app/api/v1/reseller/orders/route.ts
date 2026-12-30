import { NextRequest, after } from 'next/server';
import { z } from 'zod';
import { ok, fail } from '@/lib/http';
import { prisma } from '@/lib/prisma';
import { runJobs } from '@/lib/jobs';
import { authenticateResellerRequest, logResellerRequest, placeResellerOrder, ResellerOrderError } from '@/lib/reseller';
import { cursorCondition, encodeCursor, parseListParams } from '@/lib/pagination';
import { logError } from '@/lib/logger';

export const dynamic = 'force-dynamic';

const schema = z.object({
  productSlug: z.string().trim().min(2).max(80),
  configurationId: z.string().trim().min(1).max(80).optional().nullable(),
  addonIds: z.array(z.string().trim().min(1).max(80)).max(20).optional(),
  billingCycle: z.enum(['HOURLY', 'DAILY', 'MONTHLY', 'QUARTERLY', 'SEMIANNUAL', 'ANNUAL']).default('MONTHLY'),
  location: z.string().trim().min(1).max(100).optional().nullable(),
  operatingSystem: z.string().trim().min(1).max(100).optional().nullable(),
  gameVersion: z.string().trim().min(1).max(100).optional().nullable(),
  customerEmail: z.string().trim().email().max(160).optional().nullable(),
  customerName: z.string().trim().min(1).max(120).optional().nullable(),
  idempotencyKey: z.string().trim().min(4).max(100).optional().nullable(),
});

function serializeResellerOrder(order: {
  id: string; orderNumber: string; status: string; currency: string; subtotal: unknown; discount: unknown; tax: unknown; total: unknown; baseTotalUsd: unknown; paidAt: Date | null; provisioningError: string | null; createdAt: Date; customerEmail: string | null; customerName: string | null;
  items?: { productName: string; productSlug: string; billingCycle: string; basePriceUsd: unknown; price: unknown; configuration: unknown; metadata: unknown }[];
  services?: { id: string; name: string; status: string; nextDueAt: Date | null; externalId: string | null; ipAddress: string | null; location: string | null; operatingSystem: string | null }[];
}) {
  return {
    id: order.id,
    orderNumber: order.orderNumber,
    status: order.status,
    currency: order.currency,
    subtotalUsd: Number(order.subtotal),
    discountUsd: Number(order.discount),
    taxUsd: Number(order.tax),
    totalUsd: Number(order.total),
    baseTotalUsd: Number(order.baseTotalUsd),
    customerEmail: order.customerEmail,
    customerName: order.customerName,
    paidAt: order.paidAt,
    provisioningError: order.provisioningError,
    createdAt: order.createdAt,
    items: (order.items ?? []).map((item) => ({ productName: item.productName, productSlug: item.productSlug, billingCycle: item.billingCycle, basePriceUsd: Number(item.basePriceUsd), priceUsd: Number(item.price), configuration: item.configuration, metadata: item.metadata })),
    services: (order.services ?? []).map((service) => ({ id: service.id, name: service.name, status: service.status, nextDueAt: service.nextDueAt, pterodactylServer: service.externalId ? true : false, ipAddress: service.ipAddress, location: service.location, operatingSystem: service.operatingSystem })),
  };
}

export async function GET(request: NextRequest) {
  const started = Date.now();
  const auth = await authenticateResellerRequest(request);
  if ('response' in auth) return auth.response;
  const { reseller, apiKey } = auth.context;
  const list = parseListParams(request, { defaultLimit: 20, maxLimit: 100 });
  const status = new URL(request.url).searchParams.get('status');
  const where = { resellerId: reseller.id, ...(status ? { status: status as never } : {}), ...cursorCondition(list.cursor, 'desc') };
  const [rows, total] = await Promise.all([
    prisma.order.findMany({ where, orderBy: [{ createdAt: 'desc' }, { id: 'desc' }], take: list.limit + 1, include: { items: true, services: true } }),
    prisma.order.count({ where: { resellerId: reseller.id, ...(status ? { status: status as never } : {}) } }),
  ]);
  const hasMore = rows.length > list.limit;
  const orders = hasMore ? rows.slice(0, list.limit) : rows;
  const last = orders[orders.length - 1];
  await logResellerRequest(request, 200, true, reseller.id, null, started, { apiKeyId: apiKey.id, resellerId: reseller.id });
  return ok({
    orders: orders.map(serializeResellerOrder),
    pageInfo: { limit: list.limit, total, hasMore, nextCursor: hasMore && last ? encodeCursor({ createdAt: last.createdAt, id: last.id }) : null },
  });
}

export async function POST(request: NextRequest) {
  const started = Date.now();
  const auth = await authenticateResellerRequest(request, 'orders');
  if ('response' in auth) return auth.response;
  const { reseller, apiKey } = auth.context;
  const meta = { apiKeyId: apiKey.id, resellerId: reseller.id };
  const parsed = schema.safeParse(await request.json().catch(() => null));
  if (!parsed.success) {
    const message = parsed.error.issues[0]?.message ?? 'Invalid order request.';
    await logResellerRequest(request, 422, false, reseller.id, message, started, meta);
    return fail(message, 422);
  }
  try {
    const result = await placeResellerOrder(reseller, parsed.data);
    await logResellerRequest(request, result.alreadyProcessed ? 200 : 201, true, result.order?.id ?? reseller.id, null, started, meta);
    after(async () => {
      try { await runJobs({ limit: 2 }); } catch (error) { logError("reseller.orders.background.jobs.failed", error); }
    });
    const full = await prisma.order.findUnique({ where: { id: result.order.id }, include: { items: true, services: true } });
    return ok({ alreadyProcessed: result.alreadyProcessed, wholesaleDiscountPercent: result.wholesaleDiscountPercent, order: full ? serializeResellerOrder(full) : null }, result.alreadyProcessed ? 200 : 201);
  } catch (error) {
    if (error instanceof ResellerOrderError) {
      await logResellerRequest(request, error.status, false, reseller.id, error.message, started, meta);
      return fail(error.message, error.status);
    }
    logError("reseller.orders.post", error);
    await logResellerRequest(request, 500, false, reseller.id, 'Order creation failed.', started, meta);
    return fail('Could not create the reseller order. Check the product configuration or contact support.', 500);
  }
}
