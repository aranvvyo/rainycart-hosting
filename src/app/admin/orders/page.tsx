import Link from 'next/link';
import type { Metadata } from 'next';
import { ArrowRight, Boxes, Search } from 'lucide-react';
import { Badge, ButtonLink, EmptyState, PageHeader, StatusBadge } from '@/components/ui';
import { canViewSection, requireAdminPage } from '@/lib/admin';
import { ORDER_STATUS_LABELS, type CurrencyCode } from '@/lib/constants';
import { formatMoney, relativeTime, titleCase } from '@/lib/format';
import { prisma } from '@/lib/prisma';
import { cn } from '@/lib/utils';
import { parsePageParams } from '@/lib/pagination';
import { Pagination } from '@/components/pagination';

export const dynamic = 'force-dynamic';
export const metadata: Metadata = { title: 'Admin Orders' };

const FILTERS = ['ALL', 'PENDING_PAYMENT', 'PROVISIONING', 'ACTIVE', 'PROVISIONING_FAILED', 'FAILED', 'REFUNDED', 'CANCELLED'];

export default async function AdminOrdersPage({ searchParams }: { searchParams: Promise<{ status?: string; page?: string; limit?: string; q?: string }> }) {
  const viewer = await requireAdminPage();
  if (!canViewSection(viewer, 'orders')) return <AccessDenied />;
  const { status, page: pageParam, limit: limitParam, q } = await searchParams;
  const query = (q ?? '').trim().slice(0, 100);
  const filter = status && FILTERS.includes(status) ? status : 'ALL';
  const where = {
    ...(filter !== 'ALL' ? { status: filter as 'PENDING_PAYMENT' } : {}),
    ...(query
      ? {
          OR: [
            { orderNumber: { contains: query, mode: 'insensitive' as const } },
            { customerEmail: { contains: query, mode: 'insensitive' as const } },
            { customerName: { contains: query, mode: 'insensitive' as const } },
            { user: { email: { contains: query, mode: 'insensitive' as const } } },
            { user: { name: { contains: query, mode: 'insensitive' as const } } },
          ],
        }
      : {}),
  };
  const { page, limit, skip, totalPages } = parsePageParams({ page: pageParam, limit: limitParam }, { defaultLimit: 25 });
  const [orders, counts, total] = await Promise.all([
    prisma.order.findMany({ where, orderBy: { createdAt: 'desc' }, skip, take: limit, include: { user: { select: { name: true, email: true } }, items: { select: { productName: true, billingCycle: true } }, services: { select: { id: true, status: true } }, _count: { select: { payments: true } } } }),
    prisma.order.groupBy({ by: ['status'], _count: { _all: true } }),
    prisma.order.count({ where }),
  ]);
  const countMap = Object.fromEntries(counts.map((row) => [row.status, row._count._all]));

  return (
    <div>
      <PageHeader title="Orders" description="Every order with its payment, provisioning and service state. Paid orders move automatically to provisioning; failed or manual orders can be retried or completed here." />
      <form className="mb-5 flex max-w-xl flex-wrap items-center gap-2" action="/admin/orders">
        {filter !== 'ALL' && <input type="hidden" name="status" value={filter} />}
        <div className="relative min-w-[220px] flex-1"><Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted" /><input name="q" defaultValue={query} className="input-base pl-9" placeholder="Search order number, customer name or email" aria-label="Search orders" /></div>
        <button type="submit" className="inline-flex h-10 items-center rounded-xl bg-brand px-4 text-xs font-bold text-brand-ink transition hover:bg-brand-strong">Search</button>
        {query && <Link href={filter === 'ALL' ? '/admin/orders' : `/admin/orders?status=${filter}`} className="inline-flex h-10 items-center rounded-xl border border-line bg-card px-3 text-xs font-bold text-muted hover:text-ink">Clear</Link>}
      </form>
      <div className="mb-5 flex flex-wrap gap-2">
        {FILTERS.map((item) => (
          <Link key={item} href={item === 'ALL' ? '/admin/orders' : `/admin/orders?status=${item}`} className={cn('inline-flex h-9 items-center gap-1.5 rounded-xl border px-3 text-xs font-bold transition', filter === item ? 'border-brand bg-brand text-brand-ink' : 'border-line bg-card text-muted hover:border-brand/40 hover:text-ink')}>
            {item === 'ALL' ? 'All' : ORDER_STATUS_LABELS[item] ?? titleCase(item)}
            <span className={cn('rounded-full px-1.5 py-0.5 text-[10px] font-extrabold', filter === item ? 'bg-brand-ink/15' : 'bg-elevated text-muted')}>{item === 'ALL' ? counts.reduce((sum, row) => sum + row._count._all, 0) : countMap[item] ?? 0}</span>
          </Link>
        ))}
      </div>

      {orders.length === 0 ? (
        <div className="card-base"><EmptyState icon={Boxes} title="No orders in this view" description="When a customer starts a checkout, the order appears here immediately as Pending payment with its invoice and payment attempts." /></div>
      ) : (
        <div className="space-y-3">
          {orders.map((order) => (
            <div key={order.id} className="card-base flex flex-wrap items-center gap-x-5 gap-y-3 p-4 sm:p-5">
              <div className="min-w-[190px] flex-1">
                <div className="flex flex-wrap items-center gap-2">
                  <Link href={`/admin/orders/${order.id}`} className="font-mono text-xs font-bold text-ink hover:text-brand">{order.orderNumber}</Link>
                  <StatusBadge status={order.status} label={ORDER_STATUS_LABELS[order.status] ?? titleCase(order.status)} />
                  {order.status === 'PROVISIONING' && <Badge variant="info">Needs attention</Badge>}
                </div>
                <p className="mt-1 text-xs text-muted">{order.user.name} · {order.user.email}</p>
                <p className="mt-0.5 text-[11px] text-muted">{order.items.map((item) => item.productName).join(', ') || 'No items'} · {relativeTime(order.createdAt)}</p>
                {order.provisioningError && <p className="mt-1 max-w-2xl truncate text-[11px] font-semibold text-warning" title={order.provisioningError}>{order.provisioningError}</p>}
              </div>
              <div className="text-right">
                <p className="text-sm font-bold text-ink">{formatMoney(Number(order.total), order.currency as CurrencyCode)}</p>
                <p className="mt-0.5 text-[10px] text-muted">base {formatMoney(Number(order.baseTotalUsd), 'USD')} · {order._count.payments} payment attempt{order._count.payments === 1 ? '' : 's'}</p>
              </div>
              <Link href={`/admin/orders/${order.id}`} className="inline-flex h-9 items-center gap-1.5 rounded-xl border border-line bg-elevated/50 px-3.5 text-xs font-bold text-ink transition hover:border-brand/40 hover:text-brand">Manage <ArrowRight className="h-3.5 w-3.5" /></Link>
            </div>
          ))}
        </div>
      )}
      <Pagination page={page} pages={totalPages(total)} basePath="/admin/orders" params={{ status: filter === 'ALL' ? undefined : filter, q: query || undefined }} />
    </div>
  );
}

function AccessDenied() {
  return (
    <div className="card-base"><EmptyState icon={Search} title="You do not have access to orders" description="Your role does not include the orders.manage permission. Ask a Super Admin to update your role if you need it." action={<ButtonLink href="/admin" size="md">Back to overview</ButtonLink>} /></div>
  );
}
