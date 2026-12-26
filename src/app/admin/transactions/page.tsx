import Link from 'next/link';
import type { Metadata } from 'next';
import { CreditCard } from 'lucide-react';
import { Badge, EmptyState, PageHeader, StatusBadge } from '@/components/ui';
import { canViewSection, requireAdminPage } from '@/lib/admin';
import { PAYMENT_STATUS_LABELS, type CurrencyCode } from '@/lib/constants';
import { formatDateTime, formatMoney, titleCase } from '@/lib/format';
import { prisma } from '@/lib/prisma';
import { cn } from '@/lib/utils';
import { parsePageParams } from '@/lib/pagination';
import { Pagination } from '@/components/pagination';

export const dynamic = 'force-dynamic';
export const metadata: Metadata = { title: 'Admin Transactions' };

const FILTERS = ['ALL', 'SUCCESS', 'PENDING', 'FAILED', 'EXPIRED', 'UNDERPAID', 'REFUNDED'];

export default async function AdminTransactionsPage({ searchParams }: { searchParams: Promise<{ status?: string; page?: string; limit?: string }> }) {
  const viewer = await requireAdminPage();
  if (!canViewSection(viewer, 'transactions')) return <div className="card-base"><EmptyState icon={CreditCard} title="No access" description="Your role does not include payments.manage." /></div>;
  const { status, page: pageParam, limit: limitParam } = await searchParams;
  const filter = status && FILTERS.includes(status) ? status : 'ALL';
  const where = filter !== 'ALL' ? { status: filter as 'SUCCESS' } : {};
  const { page, limit, skip, totalPages } = parsePageParams({ page: pageParam, limit: limitParam }, { defaultLimit: 25 });
  const [payments, counts, totals, total] = await Promise.all([
    prisma.payment.findMany({ where, orderBy: { createdAt: 'desc' }, skip, take: limit, include: { user: { select: { id: true, name: true, email: true } }, order: { select: { id: true, orderNumber: true } } } }),
    prisma.payment.groupBy({ by: ['status'], _count: { _all: true } }),
    prisma.payment.aggregate({ where: { status: 'SUCCESS' }, _sum: { baseCurrencyAmount: true } }),
    prisma.payment.count({ where }),
  ]);
  const countMap = Object.fromEntries(counts.map((row) => [row.status, row._count._all]));

  return (
    <div>
      <PageHeader title="Transactions" description={`Verified revenue: ${formatMoney(Number(totals._sum.baseCurrencyAmount ?? 0), 'USD')} (USD base value). Each record keeps the display currency, USD base, settlement currency and provider references.`} />
      <div className="mb-5 flex flex-wrap gap-2">
        {FILTERS.map((item) => (
          <Link key={item} href={item === 'ALL' ? '/admin/transactions' : `/admin/transactions?status=${item}`} className={cn('inline-flex h-9 items-center gap-1.5 rounded-xl border px-3 text-xs font-bold transition', filter === item ? 'border-brand bg-brand text-brand-ink' : 'border-line bg-card text-muted hover:border-brand/40 hover:text-ink')}>
            {item === 'ALL' ? 'All' : PAYMENT_STATUS_LABELS[item] ?? titleCase(item)}
            <span className={cn('rounded-full px-1.5 py-0.5 text-[10px] font-extrabold', filter === item ? 'bg-brand-ink/15' : 'bg-elevated text-muted')}>{item === 'ALL' ? counts.reduce((sum, row) => sum + row._count._all, 0) : countMap[item] ?? 0}</span>
          </Link>
        ))}
      </div>
      {payments.length === 0 ? (
        <div className="card-base"><EmptyState icon={CreditCard} title="No payment records" description="Payment attempts from checkout, invoices and wallet top-ups appear here as soon as a customer starts one." /></div>
      ) : (
        <div className="space-y-3">
          {payments.map((payment) => (
            <div key={payment.id} className="card-base p-4 sm:p-5">
              <div className="flex flex-wrap items-start justify-between gap-3">
                <div className="min-w-0">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="text-sm font-bold text-ink">{payment.gateway === 'famgateway' ? 'FamGateway UPI' : payment.gateway === 'nowpayments' ? 'NOWPayments crypto' : 'Wallet'}</span>
                    <StatusBadge status={payment.status} label={PAYMENT_STATUS_LABELS[payment.status] ?? titleCase(payment.status)} />
                    <Badge variant="outline">{payment.method}</Badge>
                    <Link href={`/admin/orders/${payment.order.id}`} className="font-mono text-[11px] font-bold text-brand hover:underline">{payment.order.orderNumber}</Link>
                  </div>
                  <p className="mt-1 text-[11px] text-muted"><Link href={`/admin/customers/${payment.user.id}`} className="font-semibold text-ink hover:text-brand">{payment.user.name}</Link> · {payment.user.email} · {formatDateTime(payment.createdAt)}{payment.verifiedAt ? ` · verified ${formatDateTime(payment.verifiedAt)}` : ''}</p>
                  <p className="mt-1 break-all font-mono text-[10px] text-muted">provider order: {payment.providerOrderId ?? '—'} · provider payment: {payment.providerPaymentId ?? '—'}{payment.txHash ? ` · tx ${payment.txHash}` : ''}</p>
                  {payment.failureReason && <p className="mt-1 text-[11px] font-semibold text-warning">{payment.failureReason}</p>}
                </div>
                <div className="text-right text-xs">
                  <p className="text-base font-extrabold tracking-tight text-ink">{formatMoney(Number(payment.amount), payment.currency as CurrencyCode)}</p>
                  <p className="mt-0.5 text-[10px] text-muted">base {formatMoney(Number(payment.baseCurrencyAmount), 'USD')}</p>
                  <p className="mt-0.5 text-[10px] text-muted">settled {formatMoney(Number(payment.settlementAmount), payment.settlementCurrency as CurrencyCode)} @ {Number(payment.settlementExchangeRate).toFixed(4)}</p>
                </div>
              </div>
            </div>
          ))}
        </div>
      )}
      <Pagination page={page} pages={totalPages(total)} basePath="/admin/transactions" params={{ status: filter === 'ALL' ? undefined : filter }} />
    </div>
  );
}
