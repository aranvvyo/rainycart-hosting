import { NextRequest } from 'next/server';
import { ok } from '@/lib/http';
import { prisma } from '@/lib/prisma';
import { authenticateResellerRequest, logResellerRequest } from '@/lib/reseller';
import { cursorCondition, encodeCursor, parseListParams } from '@/lib/pagination';

export const dynamic = 'force-dynamic';

export async function GET(request: NextRequest) {
  const started = Date.now();
  const auth = await authenticateResellerRequest(request, 'read');
  if ('response' in auth) return auth.response;
  const { reseller, apiKey } = auth.context;
  const list = parseListParams(request, { defaultLimit: 25, maxLimit: 100 });
  const status = new URL(request.url).searchParams.get('status');
  const where = { resellerId: reseller.id, ...(status ? { status: status as never } : {}), ...cursorCondition(list.cursor, 'desc') };
  const [rows, total] = await Promise.all([
    prisma.hostingService.findMany({
      where,
      orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
      take: list.limit + 1,
      include: { pterodactylMapping: { select: { serverIdentifier: true } }, order: { select: { orderNumber: true } }, renewals: { orderBy: { createdAt: 'desc' }, take: 3 } },
    }),
    prisma.hostingService.count({ where: { resellerId: reseller.id, ...(status ? { status: status as never } : {}) } }),
  ]);
  const hasMore = rows.length > list.limit;
  const services = hasMore ? rows.slice(0, list.limit) : rows;
  const last = services[services.length - 1];
  await logResellerRequest(request, 200, true, reseller.id, null, started, { apiKeyId: apiKey.id, resellerId: reseller.id });
  return ok({
    pageInfo: { limit: list.limit, total, hasMore, nextCursor: hasMore && last ? encodeCursor({ createdAt: last.createdAt, id: last.id }) : null },
    services: services.map((service) => ({
      id: service.id,
      orderNumber: service.order?.orderNumber ?? null,
      name: service.name,
      type: service.type,
      status: service.status,
      customerEmail: service.customerEmail,
      location: service.location,
      operatingSystem: service.operatingSystem,
      ipAddress: service.ipAddress,
      billingCycle: service.billingCycle,
      nextDueAt: service.nextDueAt,
      provisionedAt: service.provisionedAt,
      suspendedAt: service.suspendedAt,
      createdAt: service.createdAt,
      pterodactyl: Boolean(service.pterodactylMapping),
      serverIdentifier: service.pterodactylMapping?.serverIdentifier ?? null,
      lastRenewal: service.renewals[0] ? { dueAt: service.renewals[0].dueAt, status: service.renewals[0].status, amountUsd: Number(service.renewals[0].amountUsd), paidAt: service.renewals[0].paidAt } : null,
    })),
  });
}
