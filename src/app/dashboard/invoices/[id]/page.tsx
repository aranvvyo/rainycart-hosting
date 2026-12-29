import Link from 'next/link';
import { notFound, redirect } from 'next/navigation';
import type { Metadata } from 'next';
import { ArrowLeft, CheckCircle2, Clock, CreditCard, Undo2 } from 'lucide-react';
import { PayOrderPanel } from '@/components/pay-order-panel';
import { PrintButton } from '@/components/print-button';
import { RefundRequestButton } from '@/components/refund-request-button';
import { Badge, StatusBadge } from '@/components/ui';
import { getViewer } from '@/lib/auth';
import { CURRENCIES, PAYMENT_STATUS_LABELS, type CurrencyCode } from '@/lib/constants';
import { formatDate, formatDateTime, formatMoney, relativeTime, titleCase } from '@/lib/format';
import { prisma } from '@/lib/prisma';
import { getFamGatewayConfig, getNowPaymentsConfig } from '@/lib/settings';
import { CUSTOMER_MAINTENANCE_MESSAGE, getPaymentMaintenance } from '@/lib/payments/maintenance';

export const dynamic = 'force-dynamic';
export const metadata: Metadata = { title: 'Invoice' };

interface LineItem {
  label?: string;
  detail?: string;
  baseUsd?: number;
  amount?: number;
  qty?: number;
}

export default async function InvoiceDetailPage({ params }: { params: Promise<{ id: string }> }) {
  const viewer = await getViewer();
  if (!viewer) redirect('/login');
  const { id } = await params;
  const invoice = await prisma.invoice.findFirst({
    where: { id, userId: viewer.id },
    include: {
      order: { select: { id: true, orderNumber: true, status: true, baseTotalUsd: true, items: { select: { productName: true, productSlug: true } } } },
      payments: { orderBy: { createdAt: 'desc' } },
    },
  });
  if (!invoice) notFound();
  const [fam, now, maintenance, refunds] = await Promise.all([getFamGatewayConfig(), getNowPaymentsConfig(), getPaymentMaintenance(), invoice.order ? prisma.refundRequest.findMany({ where: { orderId: invoice.order.id }, orderBy: { createdAt: 'desc' }, take: 10 }) : Promise.resolve([])]);
  const currency = invoice.currency as CurrencyCode;
  const refundableStatuses = ['PAID', 'PROVISIONING', 'ACTIVE', 'SUSPENDED', 'EXPIRED', 'PROVISIONING_FAILED'];
  const canRequestRefund = Boolean(invoice.order && refundableStatuses.includes(invoice.order.status));
  const approvedRefundUsd = refunds.filter((row) => row.status === 'APPROVED').reduce((sum, row) => sum + Number(row.amountUsd), 0);
  const remainingRefundUsd = invoice.order ? Math.max(0, Math.round((Number(invoice.order.baseTotalUsd) - approvedRefundUsd) * 100) / 100) : 0;
  const pendingRefund = refunds.find((row) => row.status === 'PENDING');
  const lineItems = Array.isArray(invoice.lineItems) ? (invoice.lineItems as unknown as LineItem[]) : [];
  const canPay = invoice.status === 'OPEN' || invoice.status === 'OVERDUE';
  const payments = invoice.payments;
  const paidPayment = payments.find((payment) => payment.status === 'SUCCESS');

  return (
    <div>
      <div className="mb-4 flex flex-wrap items-center justify-between gap-3 print:hidden">
        <Link href="/dashboard/invoices" className="inline-flex items-center gap-1.5 text-sm font-semibold text-muted transition hover:text-ink"><ArrowLeft className="h-4 w-4" /> All invoices</Link>
        <PrintButton />
      </div>

      <div className="card-base overflow-hidden print:border-0 print:shadow-none">
        <div className="flex flex-col gap-5 border-b border-line p-6 sm:flex-row sm:items-start sm:justify-between sm:p-8">
          <div>
            <div className="eyebrow mb-3"><span className="eyebrow-dot" /> Invoice</div>
            <h1 className="font-display text-2xl font-extrabold tracking-[-0.035em] text-ink">Swappy Hosting</h1>
            <p className="mt-1.5 text-xs leading-relaxed text-muted">Premium VPS, RDP and game server infrastructure.<br />Billing support: billing@rainycart.host</p>
          </div>
          <div className="sm:text-right">
            <p className="font-mono text-sm font-bold text-ink">{invoice.invoiceNumber}</p>
            <div className="mt-2 flex sm:justify-end"><StatusBadge status={invoice.status} label={titleCase(invoice.status)} /></div>
            <dl className="mt-3 space-y-1 text-xs text-muted">
              <div className="flex gap-2 sm:justify-end"><dt>Issued</dt><dd className="font-semibold text-ink">{formatDate(invoice.issuedAt)}</dd></div>
              <div className="flex gap-2 sm:justify-end"><dt>Due</dt><dd className="font-semibold text-ink">{formatDate(invoice.dueAt)}</dd></div>
              {invoice.paidAt && <div className="flex gap-2 sm:justify-end"><dt>Paid</dt><dd className="font-semibold text-brand">{formatDate(invoice.paidAt)}</dd></div>}
            </dl>
          </div>
        </div>

        <div className="grid gap-5 border-b border-line p-6 sm:grid-cols-2 sm:p-8">
          <div>
            <p className="text-[10px] font-bold uppercase tracking-wider text-muted">Billed to</p>
            <p className="mt-1.5 text-sm font-bold text-ink">{viewer.name}</p>
            <p className="mt-0.5 text-xs text-muted">{viewer.email}</p>
            {viewer.phone && <p className="mt-0.5 text-xs text-muted">{viewer.phone}</p>}
            {viewer.country && <p className="mt-0.5 text-xs text-muted">{viewer.country}</p>}
          </div>
          <div className="sm:text-right">
            <p className="text-[10px] font-bold uppercase tracking-wider text-muted">Order reference</p>
            {invoice.order ? (
              <>
                <p className="mt-1.5 font-mono text-sm font-bold text-ink">{invoice.order.orderNumber}</p>
                <p className="mt-0.5 text-xs text-muted">{invoice.order.items.map((item) => item.productName).join(', ')}</p>
                <p className="mt-1 text-xs text-muted">Order status: <span className="font-semibold text-ink">{titleCase(invoice.order.status)}</span></p>
              </>
            ) : (
              <p className="mt-1.5 text-xs text-muted">Service renewal</p>
            )}
          </div>
        </div>

        <div className="p-6 sm:p-8">
          <div className="overflow-x-auto">
            <table className="w-full min-w-[520px] text-left text-sm">
              <thead>
                <tr className="border-b border-line text-[10px] font-bold uppercase tracking-wider text-muted">
                  <th className="pb-3 pr-3 font-bold">Description</th>
                  <th className="px-3 pb-3 text-right font-bold">Base (USD)</th>
                  <th className="pb-3 pl-3 text-right font-bold">Amount ({currency})</th>
                </tr>
              </thead>
              <tbody>
                {lineItems.length === 0 ? (
                  <tr><td colSpan={3} className="py-5 text-xs text-muted">No line items recorded for this invoice.</td></tr>
                ) : (
                  lineItems.map((item, index) => (
                    <tr key={index} className="border-b border-line/60 last:border-0">
                      <td className="py-3 pr-3">
                        <p className="text-sm font-semibold text-ink">{item.label ?? 'Item'}</p>
                        {item.detail && <p className="mt-0.5 text-xs text-muted">{item.detail}</p>}
                      </td>
                      <td className="px-3 py-3 text-right font-mono text-xs text-muted">{item.baseUsd !== undefined ? formatMoney(Number(item.baseUsd), 'USD') : '—'}</td>
                      <td className="py-3 pl-3 text-right text-sm font-semibold text-ink">{formatMoney(Number(item.amount ?? 0), currency)}</td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>

          <div className="mt-6 flex flex-col items-stretch gap-5 sm:ml-auto sm:w-80">
            <dl className="space-y-2 text-sm">
              <div className="flex justify-between gap-4 text-muted"><dt>Subtotal</dt><dd className="font-semibold text-ink">{formatMoney(Number(invoice.subtotal), currency)}</dd></div>
              {Number(invoice.discount) > 0 && <div className="flex justify-between gap-4 text-brand"><dt>Discount</dt><dd className="font-semibold">−{formatMoney(Number(invoice.discount), currency)}</dd></div>}
              <div className="flex justify-between gap-4 text-muted"><dt>Tax</dt><dd className="font-semibold text-ink">{formatMoney(Number(invoice.tax), currency)}</dd></div>
              <div className="flex justify-between gap-4 border-t border-line pt-2.5"><dt className="font-display text-base font-bold text-ink">Total</dt><dd className="font-display text-base font-extrabold text-ink">{formatMoney(Number(invoice.total), currency)}</dd></div>
            </dl>
            <div className="rounded-xl border border-line bg-elevated/50 px-3.5 py-3 text-[11px] leading-relaxed text-muted">
              <p><strong className="text-ink">Transaction currency:</strong> {currency} ({CURRENCIES[currency].symbol}). Locked when this invoice was created; it never changes silently.</p>
              <p className="mt-1"><strong className="text-ink">Base amount:</strong> {formatMoney(Number(invoice.baseTotalUsd), 'USD')} · <strong className="text-ink">Rate used:</strong> 1 USD = {Number(invoice.exchangeRate).toFixed(4)} {currency}.</p>
            </div>
          </div>
        </div>

        {invoice.notes && <div className="border-t border-line px-6 py-4 text-xs text-muted sm:px-8"><strong className="font-bold text-ink">Notes:</strong> {invoice.notes}</div>}

        {canPay && invoice.order && (
          <div className="border-t border-line bg-elevated/30 p-6 sm:p-8 print:hidden">
            <h2 className="font-display text-base font-bold text-ink">Pay this invoice</h2>
            <p className="mt-1 text-xs leading-relaxed text-muted">
              This order is waiting for payment. Wallet settlement is in USD. FamGateway settles in INR (converted from the USD base at the current effective rate). NOWPayments settles in USD. The invoice above keeps its original {currency} amounts.
            </p>
            <div className="mt-4 max-w-xl">
              <PayOrderPanel
                orderId={invoice.order.id}
                gateways={{
                  famgateway: fam.enabled && fam.configured && !maintenance.famgateway.disabled,
                  nowpayments: now.enabled && now.configured && !maintenance.nowpayments.disabled,
                  maintenance: {
                    famgateway: maintenance.famgateway.disabled ? CUSTOMER_MAINTENANCE_MESSAGE.famgateway : null,
                    nowpayments: maintenance.nowpayments.disabled ? CUSTOMER_MAINTENANCE_MESSAGE.nowpayments : null,
                  },
                }}
                invoiceNumber={invoice.invoiceNumber}
                productName={invoice.order.items.map((item) => item.productName).join(', ')}
                orderTotal={Number(invoice.total)}
                invoiceCurrency={currency}
              />
            </div>
          </div>
        )}
      </div>

      {invoice.order && (canRequestRefund || refunds.length > 0) && (
        <div className="card-base mt-6 overflow-hidden print:hidden">
          <div className="border-b border-line px-5 py-4 sm:px-6">
            <h2 className="flex items-center gap-2 font-display text-base font-bold text-ink"><Undo2 className="h-4 w-4 text-brand" /> Refunds</h2>
            <p className="mt-0.5 text-xs text-muted">Refund requests are reviewed by billing. Approved refunds are credited to your USD wallet through the ledger. Approved so far: {formatMoney(approvedRefundUsd, 'USD')}.</p>
          </div>
          <div className="space-y-3 p-5 sm:p-6">
            {refunds.length > 0 && (
              <ul className="space-y-2">
                {refunds.map((row) => (
                  <li key={row.id} className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-line bg-elevated/30 px-3.5 py-2.5 text-xs">
                    <div><p className="font-mono font-bold text-ink">{row.refundNumber}</p><p className="mt-0.5 text-[11px] text-muted">Requested {formatDateTime(row.createdAt)} · {row.reason}{row.adminNote ? ` · Admin: ${row.adminNote}` : ''}</p></div>
                    <div className="flex items-center gap-2"><span className="font-bold text-ink">{formatMoney(Number(row.amountUsd), 'USD')}</span><StatusBadge status={row.status} /></div>
                  </li>
                ))}
              </ul>
            )}
            {pendingRefund ? (
              <p className="rounded-xl border border-warning/30 bg-warning/10 px-3.5 py-3 text-xs font-semibold text-warning">Refund request <span className="font-mono">{pendingRefund.refundNumber}</span> is waiting for billing review.</p>
            ) : canRequestRefund && remainingRefundUsd > 0 ? (
              <RefundRequestButton orderId={invoice.order.id} maxAmountUsd={remainingRefundUsd} />
            ) : canRequestRefund ? (
              <p className="text-xs text-muted">This order has no refundable amount left.</p>
            ) : null}
          </div>
        </div>
      )}

      {payments.length > 0 && (
        <div className="card-base mt-6 overflow-hidden print:mt-8 print:border-0 print:shadow-none">
          <div className="border-b border-line px-5 py-4 sm:px-6"><h2 className="flex items-center gap-2 font-display text-base font-bold text-ink"><CreditCard className="h-4 w-4 text-brand" /> Payment attempts</h2><p className="mt-0.5 text-xs text-muted">Provider references and settlement details for audit.</p></div>
          <div className="divide-y divide-line">
            {payments.map((payment) => (
              <div key={payment.id} className="flex flex-wrap items-center gap-x-4 gap-y-2 px-5 py-3.5 sm:px-6">
                <span className="flex h-8 w-8 items-center justify-center rounded-lg bg-brand-soft text-brand">{payment.status === 'SUCCESS' ? <CheckCircle2 className="h-4 w-4" /> : <Clock className="h-4 w-4" />}</span>
                <div className="min-w-0 flex-1">
                  <p className="text-xs font-bold text-ink">{payment.gateway === 'famgateway' ? 'FamGateway · UPI' : payment.gateway === 'nowpayments' ? 'NOWPayments · Crypto' : 'Wallet'} <span className="font-mono text-[10px] font-normal text-muted">· {payment.providerPaymentId || payment.providerOrderId || 'local'}</span></p>
                  <p className="mt-0.5 text-[10px] text-muted">{relativeTime(payment.createdAt)} · {payment.method} · {payment.status === 'SUCCESS' && payment.providerPaymentId ? `provider ref ${payment.providerPaymentId}` : 'no verified provider payment'}</p>
                </div>
                <div className="text-right text-xs">
                  <p className="font-bold text-ink">{formatMoney(Number(payment.amount), payment.currency as CurrencyCode)}</p>
                  <p className="text-[10px] text-muted">settles {formatMoney(Number(payment.settlementAmount), payment.settlementCurrency as CurrencyCode)}</p>
                </div>
                <StatusBadge status={payment.status} label={PAYMENT_STATUS_LABELS[payment.status] ?? titleCase(payment.status)} />
              </div>
            ))}
          </div>
          {paidPayment && <div className="border-t border-line px-5 py-3 text-[11px] text-muted sm:px-6">Verified payment recorded {paidPayment.verifiedAt ? formatDateTime(paidPayment.verifiedAt) : '—'}. Provider references are stored server-side and shown for transparency.</div>}
        </div>
      )}
    </div>
  );
}
