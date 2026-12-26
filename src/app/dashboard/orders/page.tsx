import Link from 'next/link';
import { redirect } from 'next/navigation';
import type { Metadata } from 'next';
import { ArrowRight, ListOrdered, ReceiptText, ShoppingBag } from 'lucide-react';
import { ButtonLink, EmptyState, PageHeader, StatusBadge } from '@/components/ui';
import { getViewer } from '@/lib/auth';
import { CURRENCIES, ORDER_STATUS_LABELS, type CurrencyCode } from '@/lib/constants';
import { formatDate, formatMoney, relativeTime, titleCase } from '@/lib/format';
import { prisma } from '@/lib/prisma';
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

const PAGE_SIZE = 10;

export default async function MyOrdersPage({ searchParams }: { searchParams: Promise<{ status?: string; page?: string }> }) {
  const viewer = await getViewer();
  if (!viewer) redirect('/login?next=/dashboard/orders');
  const params = await searchParams;
  const status = FILTERS.some((item) => item.value === params.status) ? params.status ?? '' : '';
  const page = Math.max(1, Number(params.page ?? 1) || 1);

  const where = { userId: viewer.id, ...(status ? { status: status as never } : {}) };
  const [orders, total] = await Promise.all([
    prisma.order.findMany({
      where,
      orderBy: { createdAt: 'desc' },
      take: PAGE_SIZE,
      skip: (page - 1) * PAGE_SIZE,
      include: {
        items: { select: { productName: true, category: true, configuration: true } },
        payments: { select: { gateway: true, status: true } },
        services: { select: { id: true, status: true } },
      },
    }),
    prisma.order.count({ where }),
  ]);
  const pages = Math.max(1, Math.ceil(total / PAGE_SIZE));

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
                      {order.orderNumber} · {relativeTime(order.createdAt)}
                      {first ? ` · ${CURRENCIES[currency]?.symbol ?? ''}${Number(order.total).toFixed(2)} ${currency}` : ''}
                    </p>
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
