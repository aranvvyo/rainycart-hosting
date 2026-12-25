import { NextRequest } from 'next/server';
import { ok, fail } from '@/lib/http';
import { prisma } from '@/lib/prisma';
import { authenticateResellerRequest, logResellerRequest } from '@/lib/reseller';

export const dynamic = 'force-dynamic';

export async function GET(request: NextRequest, context: { params: Promise<{ id: string }> }) {
  const started = Date.now();
  const auth = await authenticateResellerRequest(request);
  if ('response' in auth) return auth.response;
  const { reseller, apiKey } = auth.context;
  const meta = { apiKeyId: apiKey.id, resellerId: reseller.id };
  const { id } = await context.params;
  const order = await prisma.order.findFirst({ where: { id, resellerId: reseller.id }, include: { items: true, services: true, payments: { select: { status: true, gateway: true, amount: true, currency: true, createdAt: true, verifiedAt: true } } } });
  if (!order) {
    await logResellerRequest(request, 404, false, reseller.id, 'Order not found.', started, meta);
    return fail('Order not found.', 404);
  }
  await logResellerRequest(request, 200, true, order.id, null, started, meta);
  return ok({
    order: {
      id: order.id, orderNumber: order.orderNumber, status: order.status, currency: order.currency,
      subtotalUsd: Number(order.subtotal), discountUsd: Number(order.discount), taxUsd: Number(order.tax), totalUsd: Number(order.total), baseTotalUsd: Number(order.baseTotalUsd),
      customerEmail: order.customerEmail, customerName: order.customerName, paidAt: order.paidAt, provisioningError: order.provisioningError, createdAt: order.createdAt,
      items: order.items.map((item) => ({ productName: item.productName, productSlug: item.productSlug, billingCycle: item.billingCycle, basePriceUsd: Number(item.basePriceUsd), priceUsd: Number(item.price), configuration: item.configuration, metadata: item.metadata })),
      services: order.services.map((service) => ({ id: service.id, name: service.name, status: service.status, nextDueAt: service.nextDueAt, pterodactylServer: Boolean(service.externalId), ipAddress: service.ipAddress, location: service.location, operatingSystem: service.operatingSystem })),
      payments: order.payments.map((payment) => ({ status: payment.status, gateway: payment.gateway, amount: Number(payment.amount), currency: payment.currency, createdAt: payment.createdAt, verifiedAt: payment.verifiedAt })),
    },
  });
}
