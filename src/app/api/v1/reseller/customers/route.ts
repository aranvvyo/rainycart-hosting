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
  const orders = await prisma.order.findMany({
    where: { resellerId: reseller.id },
    orderBy: { createdAt: 'desc' },
    select: { id: true, orderNumber: true, status: true, customerEmail: true, customerName: true, baseTotalUsd: true, resellerProfitUsd: true, createdAt: true, services: { select: { id: true, name: true, status: true } } },
    take: 500,
  });
  const customers = new Map<string, { email: string | null; name: string | null; orders: number; services: number; wholesaleUsd: number; profitUsd: number; lastOrderAt: Date }>();
  for (const order of orders) {
    const key = (order.customerEmail ?? order.customerName ?? 'unassigned').toLowerCase();
    const current = customers.get(key) ?? { email: order.customerEmail, name: order.customerName, orders: 0, services: 0, wholesaleUsd: 0, profitUsd: 0, lastOrderAt: order.createdAt };
    current.orders += 1;
    current.services += order.services.length;
    current.wholesaleUsd = Math.round((current.wholesaleUsd + Number(order.baseTotalUsd)) * 100) / 100;
    current.profitUsd = Math.round((current.profitUsd + Number(order.resellerProfitUsd ?? 0)) * 100) / 100;
    if (order.createdAt > current.lastOrderAt) current.lastOrderAt = order.createdAt;
    customers.set(key, current);
  }
  await logResellerRequest(request, 200, true, reseller.id, null, started, { apiKeyId: apiKey.id, resellerId: reseller.id });
  return ok({ customers: Array.from(customers.values()) });
}
