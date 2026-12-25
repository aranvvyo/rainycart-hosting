import { NextRequest } from 'next/server';
import { ok } from '@/lib/http';
import { prisma } from '@/lib/prisma';
import { authenticateResellerRequest, logResellerRequest } from '@/lib/reseller';

export const dynamic = 'force-dynamic';

export async function GET(request: NextRequest) {
  const started = Date.now();
  const auth = await authenticateResellerRequest(request, 'read');
  if ('response' in auth) return auth.response;
  const { reseller, apiKey } = auth.context;
  const services = await prisma.hostingService.findMany({
    where: { resellerId: reseller.id },
    orderBy: { createdAt: 'desc' },
    take: 100,
    include: { pterodactylMapping: { select: { serverIdentifier: true } }, order: { select: { orderNumber: true } }, renewals: { orderBy: { createdAt: 'desc' }, take: 3 } },
  });
  await logResellerRequest(request, 200, true, reseller.id, null, started, { apiKeyId: apiKey.id, resellerId: reseller.id });
  return ok({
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
