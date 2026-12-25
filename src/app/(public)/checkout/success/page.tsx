import type { Metadata } from 'next';
import { notFound, redirect } from 'next/navigation';
import { CheckoutSuccess, type SuccessOrder } from '@/components/checkout-success';
import { getViewer } from '@/lib/auth';
import { prisma } from '@/lib/prisma';
import type { BillingCycle } from '@prisma/client';
import type { CurrencyCode } from '@/lib/constants';

export const dynamic = 'force-dynamic';
export const metadata: Metadata = { title: 'Order Confirmation' };

export default async function CheckoutSuccessPage({ searchParams }: { searchParams: Promise<{ order?: string }> }) {
  const { order: orderId } = await searchParams;
  const viewer = await getViewer();
  if (!viewer) redirect(`/login?next=${encodeURIComponent(`/checkout/success?order=${orderId ?? ''}`)}`);
  if (!orderId) notFound();

  const order = await prisma.order.findUnique({
    where: { id: orderId },
    include: {
      invoice: true,
      items: true,
      payments: { orderBy: { createdAt: 'desc' } },
      services: { orderBy: { createdAt: 'asc' } },
    },
  });
  if (!order || order.userId !== viewer.id) notFound();

  const serialized: SuccessOrder = {
    id: order.id,
    orderNumber: order.orderNumber,
    status: order.status,
    currency: order.currency,
    subtotal: Number(order.subtotal),
    discount: Number(order.discount),
    tax: Number(order.tax),
    total: Number(order.total),
    baseTotalUsd: Number(order.baseTotalUsd),
    exchangeRate: Number(order.exchangeRate),
    couponCode: order.couponCode,
    paidAt: order.paidAt?.toISOString() ?? null,
    provisioningError: order.provisioningError,
    createdAt: order.createdAt.toISOString(),
    customerEmail: order.customerEmail,
    invoice: order.invoice
      ? {
          invoiceNumber: order.invoice.invoiceNumber,
          status: order.invoice.status,
          dueAt: order.invoice.dueAt.toISOString(),
          lineItems: (order.invoice.lineItems as { label: string; detail?: string | null; amount: number }[]) ?? [],
        }
      : null,
    items: order.items.map((item) => ({
      id: item.id,
      productName: item.productName,
      productSlug: item.productSlug,
      billingCycle: item.billingCycle as BillingCycle,
      price: Number(item.price),
    })),
    payments: order.payments.map((payment) => ({
      gateway: payment.gateway,
      method: payment.method,
      status: payment.status,
      currency: payment.currency as CurrencyCode,
      amount: Number(payment.amount),
      settlementCurrency: payment.settlementCurrency as CurrencyCode,
      settlementAmount: Number(payment.settlementAmount),
      providerPaymentId: payment.providerPaymentId,
      createdAt: payment.createdAt.toISOString(),
      verifiedAt: payment.verifiedAt?.toISOString() ?? null,
    })),
    services: order.services.map((service) => ({ id: service.id, name: service.name, status: service.status, type: service.type })),
  };

  return <CheckoutSuccess order={serialized} />;
}
