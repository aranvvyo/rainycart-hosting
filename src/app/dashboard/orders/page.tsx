import Link from 'next/link';
import { redirect } from 'next/navigation';
import type { Metadata } from 'next';
import { ArrowRight, ListOrdered, ReceiptText, ShoppingBag } from 'lucide-react';
import { ButtonLink, EmptyState, PageHeader, StatusBadge } from '@/components/ui';
import { getViewer } from '@/lib/auth';
import { CURRENCIES, ORDER_STATUS_LABELS, type CurrencyCode } from '@/lib/constants';
import { formatDate, formatMoney, relativeTime, titleCase } from '@/lib/format';
import { prisma } from '@/lib/prisma';
import { parsePageParams } from '@/lib/pagination';
import { cn } from '@/lib/utils';

export const dynamic = 'force-dynamic';
export const metadata: Metadata = { title: 'My Orders' };

const FILTERS = [
  { value: '', label: 'All' },
  { value: 'PENDING_PAYMENT', label: 'Pending payment' },
  { value: 'PAID', label: 'Paid' },
  { value: 'PROVISIONING', label: 'Provisioning' },
  { value: 'ACTIVE', label: 'Active' },
  { value: 'CANCELLED', label: 'Cancelled' },
];

const PAGE_SIZE = 25;

const PROGRESS: Record<string, { percent: number; next: string }> = {
  PENDING_PAYMENT: { percent: 25, next: 'Complete payment from your invoice to start provisioning.' },
  PAID: { percent: 40, next: 'Payment is verified. Your order is queued for provisioning.' },
  PROVISIONING: { percent: 65, next: 'Our team is setting up your service. Watch this page and your notifications for updates.' },
  ACTIVE: { percent: 100, next: 'Your service is active. Open My Services to manage it.' },
  SUSPENDED: { percent: 100, next: 'Contact support to restore this service.' },
  FAILED: { percent: 100, next: 'Payment did not complete. Start a new payment attempt from your invoice.' },
  PROVISIONING_FAILED: { percent: 100, next: 'Provisioning needs attention. Our team has been notified; open a support ticket if you need help.' },
  CANCELLED: { percent: 100, next: 'This order was cancelled. You can place a new order any time.' },
  REFUNDED: { percent: 100, next: 'This order was refunded. Check your wallet or transactions for details.' },
  EXPIRED: { percent: 100, next: 'This order expired. Place a new order to continue.' },
};

function OrderProgress({ status }: { status: string }) {
  const meta = PROGRESS[status] ?? { percent: 50, next: 'Track updates on this page.' };
  const steps = ['Order placed', 'Payment', 'Provisioning', 'Active'];
  const reached = status === 'PENDING_PAYMENT' || status === 'FAILED' ? 1 : status === 'PAID' ? 2 : status === 'PROVISIONING' ? 3 : 4;
  return (
    <div className="mt-2 w-full max-w-xl">
      <div className="flex items-center gap-1.5" aria-label={`Order progress: ${meta.percent}%`}>
        {steps.map((step, index) => (
          <div key={step} className="flex flex-1 flex-col gap-1">
            <span className={cn('h-1.5 rounded-full', index < reached ? 'bg-brand' : 'bg-elevated')} />
            <span className={cn('text-[9px] font-bold uppercase tracking-wider', index < reached ? 'text-brand' : 'text-muted/70')}>{step}</span>
          </div>
        ))}
      </div>
      <p className="mt-1.5 text-[11px] leading-relaxed text-muted"><strong className="font-bold text-ink">Next step:</strong> {meta.next}</p>
    </div>
  );
}

export default async function MyOrdersPage({ searchParams }: { searchParams: Promise<{ status?: string; page?: string }> }) {
  const viewer = await getViewer();
  if (!viewer) redirect('/login?next=/dashboard/orders');
  const params = await searchParams;
  const status = FILTERS.some((item) => item.value === params.status) ? params.status ?? '' : '';
  const { page, limit, skip } = parsePageParams({ page: params.page }, { defaultLimit: PAGE_SIZE });

  const where = { userId: viewer.id, ...(status ? { status: status as never } : {}) };
  const [orders, total] = await Promise.all([
    prisma.order.findMany({
      where,
      orderBy: { createdAt: 'desc' },
      take: limit,
      skip,
      include: {
        items: { select: { productName: true, category: true, configuration: true } },
        payments: { select: { gateway: true, status: true } },
        services: { select: { id: true, status: true } },
      },
    }),
    prisma.order.count({ where }),
  ]);
  const pages = Math.max(1, Math.ceil(total / limit));

  return (
    <div>
      <PageHeader
        title="My Orders"
        description="Every order on your account with its real payment and provisioning state. Open an order to see its invoice and payment details."
        actions={<ButtonLink href="/pricing" size="md"><ShoppingBag className="h-4 w-4" /> Order new service</ButtonLink>}
      />

      <div className="mb-4 flex flex-wrap gap-2">
        {FILTERS.map((filter) => {
          const active = status === filter.value;
          const query = new URLSearchParams();
          if (filter.value) query.set('status', filter.value);
          return (
            <Link
              key={filter.value || 'all'}
              href={`/dashboard/orders${query.size > 0 ? `?${query.toString()}` : ''}`}
              className={cn(
                'rounded-full border px-3.5 py-1.5 text-xs font-bold transition',
                active ? 'border-brand bg-brand text-brand-ink' : 'border-line bg-card text-muted hover:border-brand/40 hover:text-ink'
              )}
            >
              {filter.label}
            </Link>
          );
        })}
        <span className="ml-auto self-center text-xs text-muted">{total} order{total === 1 ? '' : 's'}</span>
      </div>

      {orders.length === 0 ? (
        <div className="nexus-panel">
          <EmptyState
            icon={ListOrdered}
            title={status ? 'No orders with this status' : 'No orders yet'}
            description="Your first server is a few clicks away. Pick a plan, configure it and pay in your preferred currency."
            action={<ButtonLink href="/pricing" size="md">Browse plans <ArrowRight className="h-4 w-4" /></ButtonLink>}
          />
        </div>
      ) : (
        <div className="nexus-panel overflow-hidden">
          <div className="divide-y divide-line">
            {orders.map((order) => {
              const currency = order.currency as CurrencyCode;
              const first = order.items[0];
              return (
                <div key={order.id} className="flex flex-wrap items-center gap-x-4 gap-y-2 px-5 py-4 transition hover:bg-elevated/40 sm:px-6">
                  <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl border border-line bg-elevated text-brand"><ReceiptText className="h-4 w-4" /></span>
                  <div className="min-w-0 flex-1">
                    <p className="truncate text-sm font-bold text-ink">{order.items.map((item) => item.productName).join(', ') || 'Order'}</p>
                    <p className="mt-0.5 truncate font-mono text-[11px] text-muted">
                      {order.orderNumber} · created {formatDate(order.createdAt)} · {relativeTime(order.createdAt)}
                      {first ? ` · ${CURRENCIES[currency]?.symbol ?? ''}${Number(order.total).toFixed(2)} ${currency}` : ''}
                    </p>
                    <OrderProgress status={order.status} />
                    {order.customerDescription && (
                      <div className="mt-2 rounded-xl border border-line bg-elevated/40 px-3.5 py-2.5 text-xs leading-relaxed text-ink">
                        <span className="mb-0.5 block text-[10px] font-bold uppercase tracking-wider text-muted">Update from our team (read-only)</span>
                        <span className="whitespace-pre-wrap">{order.customerDescription}</span>
                      </div>
                    )}
                    <div className="mt-1 flex flex-wrap gap-2 text-[10px] text-muted">
                      {order.payments.slice(0, 1).map((payment, index) => (
                        <span key={index} className="rounded-full border border-line bg-elevated px-2 py-0.5">
                          {payment.gateway === 'wallet' ? 'Wallet' : payment.gateway === 'famgateway' ? 'UPI' : payment.gateway === 'nowpayments' ? 'Crypto' : payment.gateway} · {payment.status.toLowerCase()}
                        </span>
                      ))}
                      {order.services.length > 0 && <span className="rounded-full border border-line bg-elevated px-2 py-0.5">{order.services.length} service{order.services.length === 1 ? '' : 's'}</span>}
                      {order.paidAt && <span className="rounded-full border border-line bg-elevated px-2 py-0.5">Paid {formatDate(order.paidAt)}</span>}
                    </div>
                  </div>
                  <StatusBadge status={order.status} label={ORDER_STATUS_LABELS[order.status] ?? titleCase(order.status)} />
                  <div className="w-24 text-right text-sm font-bold text-ink">{formatMoney(Number(order.total), currency)}</div>
                  {['PAID', 'PROVISIONING', 'ACTIVE', 'SUSPENDED'].includes(order.status) && (
                    <Link href={`/checkout/success?order=${order.id}`} className="inline-flex items-center gap-1 text-xs font-bold text-brand hover:underline">
                      Details <ArrowRight className="h-3.5 w-3.5" />
                    </Link>
                  )}
                  {order.status === 'PENDING_PAYMENT' && (
                    <Link href={`/checkout/success?order=${order.id}`} className="inline-flex items-center gap-1 text-xs font-bold text-brand hover:underline">
                      Pay / view <ArrowRight className="h-3.5 w-3.5" />
                    </Link>
                  )}
                </div>
              );
            })}
          </div>
          {pages > 1 && (
            <div className="flex items-center justify-between gap-3 border-t border-line px-5 py-3 text-xs text-muted">
              <span>Page {page} of {pages}</span>
              <div className="flex gap-2">
                {page > 1 && (
                  <Link href={`/dashboard/orders?${new URLSearchParams({ ...(status ? { status } : {}), page: String(page - 1) }).toString()}`} className="rounded-lg border border-line bg-card px-3 py-1.5 font-bold text-ink hover:border-brand/40">
                    Previous
                  </Link>
                )}
                {page < pages && (
                  <Link href={`/dashboard/orders?${new URLSearchParams({ ...(status ? { status } : {}), page: String(page + 1) }).toString()}`} className="rounded-lg border border-line bg-card px-3 py-1.5 font-bold text-ink hover:border-brand/40">
                    Next
                  </Link>
                )}
              </div>
            </div>
          )}
        </div>
      )}
    </div>
  );
}
