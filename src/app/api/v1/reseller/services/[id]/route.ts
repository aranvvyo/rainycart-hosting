import { NextRequest } from 'next/server';
import { fail, ok } from '@/lib/http';
import { prisma } from '@/lib/prisma';
import { authenticateResellerRequest, logResellerRequest } from '@/lib/reseller';

export const dynamic = 'force-dynamic';

export async function GET(request: NextRequest, context: { params: Promise<{ id: string }> }) {
  const started = Date.now();
  const auth = await authenticateResellerRequest(request, 'read');
  if ('response' in auth) return auth.response;
  const { reseller, apiKey } = auth.context;
  const meta = { apiKeyId: apiKey.id, resellerId: reseller.id };
  const { id } = await context.params;
  const service = await prisma.hostingService.findFirst({
    where: { id, resellerId: reseller.id },
    include: {
      order: { select: { id: true, orderNumber: true, status: true } },
      pterodactylMapping: { select: { serverIdentifier: true, serverUuid: true, allocationId: true } },
      renewals: { orderBy: { createdAt: 'desc' }, take: 20 },
    },
  });
  if (!service) {
    await logResellerRequest(request, 404, false, reseller.id, 'Service not found.', started, meta);
    return fail('Service not found.', 404);
  }
  await logResellerRequest(request, 200, true, service.id, null, started, meta);
  return ok({
    service: {
      id: service.id,
      orderId: service.orderId,
      orderNumber: service.order?.orderNumber ?? null,
      name: service.name,
      type: service.type,
      status: service.status,
      customerEmail: service.customerEmail,
      location: service.location,
      operatingSystem: service.operatingSystem,
      ipAddress: service.ipAddress,
      hostname: service.hostname,
      cpuCores: Number(service.cpuCores),
      memoryMb: service.memoryMb,
      diskMb: service.diskMb,
      bandwidthTb: service.bandwidthTb,
      billingCycle: service.billingCycle,
      price: Number(service.price),
      currency: service.currency,
      nextDueAt: service.nextDueAt,
      provisionedAt: service.provisionedAt,
      suspendedAt: service.suspendedAt,
      cancellationRequestedAt: service.cancellationRequestedAt,
      lastSyncedAt: service.lastSyncedAt,
      pterodactyl: service.pterodactylMapping ? { serverIdentifier: service.pterodactylMapping.serverIdentifier, allocationId: service.pterodactylMapping.allocationId } : null,
      renewals: service.renewals.map((renewal) => ({ id: renewal.id, dueAt: renewal.dueAt, amountUsd: Number(renewal.amountUsd), status: renewal.status, gateway: renewal.gateway, paidAt: renewal.paidAt, createdAt: renewal.createdAt })),
    },
  });
}
