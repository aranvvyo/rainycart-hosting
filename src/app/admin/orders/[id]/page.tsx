import Link from 'next/link';
import { notFound } from 'next/navigation';
import type { Metadata } from 'next';
import { ArrowLeft, CreditCard, FileText, User as UserIcon } from 'lucide-react';
import { AdminOrderActions, AdminOrderDescriptionForm, AdminServicePanel } from '@/components/admin/admin-actions';
import { Badge, PageHeader, StatusBadge } from '@/components/ui';
import { canViewSection, requireAdminPage } from '@/lib/admin';
import { BILLING_CYCLES, ORDER_STATUS_LABELS, PAYMENT_STATUS_LABELS, type BillingCycleCode, type CurrencyCode } from '@/lib/constants';
import { formatDate, formatDateTime, formatMoney, titleCase } from '@/lib/format';
import { prisma } from '@/lib/prisma';

export const dynamic = 'force-dynamic';
export const metadata: Metadata = { title: 'Order Details' };

export default async function AdminOrderDetailPage({ params }: { params: Promise<{ id: string }> }) {
  const viewer = await requireAdminPage();
  const { id } = await params;
  if (!canViewSection(viewer, 'orders')) notFound();
  const order = await prisma.order.findUnique({
    where: { id },
    include: {
      user: { select: { id: true, name: true, email: true, phone: true } },
      items: { include: { product: { select: { fulfillment: true, supplier: { select: { name: true } } } } } },
      payments: { orderBy: { createdAt: 'desc' } },
      invoice: { select: { id: true, invoiceNumber: true, status: true } },
      services: { include: { pterodactylMapping: true, product: { select: { fulfillment: true } } } },
      reseller: { include: { user: { select: { name: true, email: true } } } },
      coupon: { select: { code: true } },
    },
  });
  if (!order) notFound();

  return (
    <div>
      <Link href="/admin/orders" className="mb-4 inline-flex items-center gap-1.5 text-sm font-semibold text-muted transition hover:text-ink"><ArrowLeft className="h-4 w-4" /> All orders</Link>
      <PageHeader
        eyebrow="Order"
        title={order.orderNumber}
        description={`Placed ${formatDateTime(order.createdAt)} by ${order.user.name} (${order.user.email}).`}
      >
        <div className="mt-3 flex flex-wrap items-center gap-2">
          <StatusBadge status={order.status} label={ORDER_STATUS_LABELS[order.status] ?? titleCase(order.status)} />
          {order.invoice && <Link href={`/dashboard/invoices/${order.invoice.id}`} className="text-xs font-bold text-brand hover:underline">{order.invoice.invoiceNumber}</Link>}
          {order.reseller && <Badge variant="outline">Reseller: {order.reseller.user.email}</Badge>}
          {order.couponCode && <Badge variant="outline">Coupon {order.couponCode}</Badge>}
        </div>
      </PageHeader>

      {order.provisioningError && (
        <div className="mb-6 rounded-2xl border border-warning/30 bg-warning/10 px-4 py-3.5 text-xs leading-relaxed text-warning">
          <strong className="font-bold">Provisioning note:</strong> {order.provisioningError}
        </div>
      )}

      <div className="grid gap-6 xl:grid-cols-[1.2fr_0.8fr]">
        <div className="space-y-6">
          <AdminOrderDescriptionForm orderId={order.id} initialDescription={order.customerDescription ?? ''} />
          <section className="card-base overflow-hidden">
            <div className="border-b border-line px-5 py-4"><h2 className="font-display text-base font-bold text-ink">Order items</h2></div>
            <div className="divide-y divide-line">
              {order.items.map((item) => {
                const config = (item.configuration ?? {}) as Record<string, unknown>;
                const meta = (item.metadata ?? {}) as Record<string, unknown>;
                return (
                  <div key={item.id} className="px-5 py-4">
                    <div className="flex flex-wrap items-start justify-between gap-3">
                      <div>
                        <p className="text-sm font-bold text-ink">{item.productName}</p>
                        <p className="mt-0.5 text-[11px] text-muted">{item.category.replace('_', ' ')} · {BILLING_CYCLES[item.billingCycle as BillingCycleCode]?.label ?? item.billingCycle} · fulfilment {item.fulfillment}{item.product?.supplier ? ` via ${item.product.supplier.name}` : ''}</p>
                      </div>
                      <div className="text-right"><p className="text-sm font-bold text-ink">{formatMoney(Number(item.price), item.currency as CurrencyCode)}</p><p className="mt-0.5 text-[10px] text-muted">base {formatMoney(Number(item.basePriceUsd), 'USD')}</p></div>
                    </div>
                    <dl className="mt-3 grid grid-cols-2 gap-2 text-[11px] sm:grid-cols-4">
                      <div className="rounded-lg border border-line bg-elevated/40 px-2.5 py-2"><dt className="text-[9px] font-bold uppercase tracking-wider text-muted">CPU</dt><dd className="mt-0.5 font-semibold text-ink">{Number(config.cpuCores ?? 0)} vCPU</dd></div>
                      <div className="rounded-lg border border-line bg-elevated/40 px-2.5 py-2"><dt className="text-[9px] font-bold uppercase tracking-wider text-muted">RAM</dt><dd className="mt-0.5 font-semibold text-ink">{Number(config.memoryMb ?? 0)} MB</dd></div>
                      <div className="rounded-lg border border-line bg-elevated/40 px-2.5 py-2"><dt className="text-[9px] font-bold uppercase tracking-wider text-muted">Storage</dt><dd className="mt-0.5 font-semibold text-ink">{Number(config.diskMb ?? 0)} MB</dd></div>
                      <div className="rounded-lg border border-line bg-elevated/40 px-2.5 py-2"><dt className="text-[9px] font-bold uppercase tracking-wider text-muted">Location</dt><dd className="mt-0.5 truncate font-semibold text-ink">{String(meta.location ?? config.location ?? '—')}</dd></div>
                    </dl>
                    {Boolean(meta.operatingSystem) && <p className="mt-2 text-[11px] text-muted">OS / game: <span className="font-semibold text-ink">{String(meta.operatingSystem)}</span>{meta.gameVersion ? ` · version ${String(meta.gameVersion)}` : ''}</p>}
                  </div>
                );
              })}
            </div>
          </section>

          <section className="card-base p-5">
            <h2 className="font-display text-base font-bold text-ink">Services on this order</h2>
            <p className="mt-1 text-xs text-muted">Activate manual services with the real delivered details, or suspend, unsuspend and terminate services here. Pterodactyl services use the panel API.</p>
            <div className="mt-4 space-y-3">
              {order.services.length === 0 && <p className="rounded-xl border border-dashed border-line px-4 py-5 text-center text-xs text-muted">No services exist for this order yet. They are created when the payment is verified.</p>}
              {order.services.map((service) => (
                <AdminServicePanel key={service.id} service={{ id: service.id, name: service.name, status: service.status, type: service.type, hasMapping: Boolean(service.pterodactylMapping), fulfillment: service.product?.fulfillment ?? 'MANUAL', ipAddress: service.ipAddress, operatingSystem: service.operatingSystem, archivedAt: service.archivedAt ? service.archivedAt.toISOString() : null }} />
              ))}
            </div>
          </section>

          <section className="card-base p-5">
            <h2 className="font-display text-base font-bold text-ink">Order actions</h2>
            <p className="mt-1 mb-3 text-xs leading-relaxed text-muted">Retry provisioning after fixing a panel or product problem. Refunds are issued to the customer&apos;s USD wallet and cancel the order&apos;s services; gateway-side refunds are not automated because no provider refund endpoints are verified.</p>
            <AdminOrderActions orderId={order.id} status={order.status} />
          </section>
        </div>

        <aside className="space-y-6">
          <section className="card-base p-5">
            <h2 className="flex items-center gap-2 font-display text-base font-bold text-ink"><FileText className="h-4 w-4 text-brand" /> Financial summary</h2>
            <dl className="mt-4 space-y-2 text-xs">
              <div className="flex justify-between gap-3 text-muted"><dt>Subtotal ({order.currency})</dt><dd className="font-semibold text-ink">{formatMoney(Number(order.subtotal), order.currency as CurrencyCode)}</dd></div>
              <div className="flex justify-between gap-3 text-muted"><dt>Discount</dt><dd className="font-semibold text-ink">−{formatMoney(Number(order.discount), order.currency as CurrencyCode)}</dd></div>
              <div className="flex justify-between gap-3 text-muted"><dt>Tax</dt><dd className="font-semibold text-ink">{formatMoney(Number(order.tax), order.currency as CurrencyCode)}</dd></div>
              <div className="flex justify-between gap-3 border-t border-line pt-2.5"><dt className="font-bold text-ink">Total charged</dt><dd className="font-display text-base font-extrabold text-ink">{formatMoney(Number(order.total), order.currency as CurrencyCode)}</dd></div>
              <div className="flex justify-between gap-3 text-muted"><dt>USD base total</dt><dd className="font-semibold text-ink">{formatMoney(Number(order.baseTotalUsd), 'USD')}</dd></div>
              <div className="flex justify-between gap-3 text-muted"><dt>Rate locked at order</dt><dd className="font-semibold text-ink">1 USD = {Number(order.exchangeRate).toFixed(4)} {order.currency}</dd></div>
            </dl>
            <div className="mt-4 border-t border-line pt-3 text-xs text-muted">
              <p className="flex items-center gap-2"><UserIcon className="h-3.5 w-3.5" /><Link href={`/admin/customers/${order.user.id}`} className="font-bold text-brand hover:underline">{order.user.name}</Link></p>
              <p className="mt-1">{order.user.email}{order.user.phone ? ` · ${order.user.phone}` : ''}</p>
              {order.paidAt && <p className="mt-1">Paid {formatDateTime(order.paidAt)}</p>}
              {order.customerEmail && <p className="mt-1">Billing email: {order.customerEmail}</p>}
              {order.notes && <p className="mt-2 rounded-lg border border-line bg-elevated/40 px-3 py-2">Customer note: {order.notes}</p>}
            </div>
          </section>

          <section className="card-base overflow-hidden">
            <div className="border-b border-line px-5 py-4"><h2 className="flex items-center gap-2 font-display text-base font-bold text-ink"><CreditCard className="h-4 w-4 text-brand" /> Payment attempts</h2><p className="mt-0.5 text-xs text-muted">Successful payments are the only activation trigger.</p></div>
            {order.payments.length === 0 ? <p className="px-5 py-6 text-xs text-muted">No payment attempt yet. The customer can pay this order from the invoice page.</p> : (
              <div className="divide-y divide-line">
                {order.payments.map((payment) => (
                  <div key={payment.id} className="px-5 py-3.5">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <span className="text-xs font-bold text-ink">{payment.gateway === 'famgateway' ? 'FamGateway UPI' : payment.gateway === 'nowpayments' ? 'NOWPayments crypto' : 'Wallet'}</span>
                      <StatusBadge status={payment.status} label={PAYMENT_STATUS_LABELS[payment.status] ?? titleCase(payment.status)} />
                    </div>
                    <p className="mt-1 text-[11px] text-muted">{formatMoney(Number(payment.amount), payment.currency as CurrencyCode)} → settles {formatMoney(Number(payment.settlementAmount), payment.settlementCurrency as CurrencyCode)} @ {Number(payment.settlementExchangeRate).toFixed(4)}</p>
                    <p className="mt-1 break-all font-mono text-[10px] text-muted">provider order: {payment.providerOrderId ?? '—'} · payment: {payment.providerPaymentId ?? '—'}</p>
                    {payment.txHash && <p className="mt-0.5 break-all font-mono text-[10px] text-muted">tx: {payment.txHash}</p>}
                    {payment.failureReason && <p className="mt-1 text-[11px] font-semibold text-warning">{payment.failureReason}</p>}
                    <p className="mt-1 text-[10px] text-muted">{formatDateTime(payment.createdAt)}{payment.verifiedAt ? ` · verified ${formatDateTime(payment.verifiedAt)}` : ''}</p>
                  </div>
                ))}
              </div>
            )}
          </section>

          <div className="rounded-2xl border border-line bg-card p-5 text-xs leading-relaxed text-muted shadow-soft">
            <strong className="font-bold text-ink">Order timeline:</strong> {formatDate(order.createdAt)} created{order.paidAt ? ` → ${formatDate(order.paidAt)} paid` : ''}{order.provisioningStartedAt ? ` → ${formatDate(order.provisioningStartedAt)} provisioning started` : ''}. Service statuses: {order.services.length === 0 ? 'none yet' : order.services.map((service) => `${service.name}: ${service.status}`).join('; ')}.
          </div>
        </aside>
      </div>
    </div>
  );
}
