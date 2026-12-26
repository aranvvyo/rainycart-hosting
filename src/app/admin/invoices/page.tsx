import Link from 'next/link';
import type { Metadata } from 'next';
import { ArrowRight, FileText } from 'lucide-react';
import { EmptyState, PageHeader, StatusBadge } from '@/components/ui';
import { canViewSection, requireAdminPage } from '@/lib/admin';
import type { CurrencyCode } from '@/lib/constants';
import { formatDate, formatMoney, titleCase } from '@/lib/format';
import { prisma } from '@/lib/prisma';
import { cn } from '@/lib/utils';
import { parsePageParams } from '@/lib/pagination';
import { Pagination } from '@/components/pagination';

export const dynamic = 'force-dynamic';
export const metadata: Metadata = { title: 'Admin Invoices' };

const FILTERS = ['ALL', 'OPEN', 'PAID', 'OVERDUE', 'VOID', 'REFUNDED'];

export default async function AdminInvoicesPage({ searchParams }: { searchParams: Promise<{ status?: string; page?: string; limit?: string }> }) {
  const viewer = await requireAdminPage();
  if (!canViewSection(viewer, 'invoices')) return <div className="card-base"><EmptyState icon={FileText} title="No access" description="Your role does not include invoices.manage." /></div>;
  const { status, page: pageParam, limit: limitParam } = await searchParams;
  const filter = status && FILTERS.includes(status) ? status : 'ALL';
  const where = filter !== 'ALL' ? { status: filter as 'OPEN' } : {};
  const { page, limit, skip, totalPages } = parsePageParams({ page: pageParam, limit: limitParam }, { defaultLimit: 25 });
  const [invoices, counts, total] = await Promise.all([
    prisma.invoice.findMany({ where, orderBy: { issuedAt: 'desc' }, skip, take: limit, include: { user: { select: { id: true, name: true, email: true } }, order: { select: { id: true, orderNumber: true, status: true } } } }),
    prisma.invoice.groupBy({ by: ['status'], _count: { _all: true } }),
    prisma.invoice.count({ where }),
  ]);
  const countMap = Object.fromEntries(counts.map((row) => [row.status, row._count._all]));
  return (
    <div>
      <PageHeader title="Invoices" description="All customer invoices with their original transaction currency, exchange rate and paid state. Invoices are never rewritten when display currencies change." />
      <div className="mb-5 flex flex-wrap gap-2">
        {FILTERS.map((item) => (
          <Link key={item} href={item === 'ALL' ? '/admin/invoices' : `/admin/invoices?status=${item}`} className={cn('inline-flex h-9 items-center gap-1.5 rounded-xl border px-3 text-xs font-bold transition', filter === item ? 'border-brand bg-brand text-brand-ink' : 'border-line bg-card text-muted hover:border-brand/40 hover:text-ink')}>
            {item === 'ALL' ? 'All' : titleCase(item)}
            <span className={cn('rounded-full px-1.5 py-0.5 text-[10px] font-extrabold', filter === item ? 'bg-brand-ink/15' : 'bg-elevated text-muted')}>{item === 'ALL' ? counts.reduce((sum, row) => sum + row._count._all, 0) : countMap[item] ?? 0}</span>
          </Link>
        ))}
      </div>
      {invoices.length === 0 ? <div className="card-base"><EmptyState icon={FileText} title="No invoices in this view" description="Invoices are generated for every order, renewal and wallet top-up." /></div> : (
        <div className="card-base overflow-hidden">
          <div className="hidden grid-cols-[1.1fr_1.2fr_0.7fr_0.7fr_0.8fr_0.9fr_auto] gap-3 border-b border-line bg-elevated/40 px-5 py-3 text-[10px] font-bold uppercase tracking-wider text-muted lg:grid"><span>Invoice</span><span>Customer</span><span>Issued</span><span>Status</span><span>Currency</span><span className="text-right">Total</span><span className="w-10" /></div>
          <div className="divide-y divide-line">
            {invoices.map((invoice) => (
              <div key={invoice.id} className="grid gap-x-3 gap-y-2 px-5 py-4 transition hover:bg-elevated/30 lg:grid-cols-[1.1fr_1.2fr_0.7fr_0.7fr_0.8fr_0.9fr_auto] lg:items-center">
                <div><p className="font-mono text-xs font-bold text-ink">{invoice.invoiceNumber}</p>{invoice.order && <p className="mt-0.5 text-[10px] text-muted">Order {invoice.order.orderNumber}</p>}</div>
                <div className="min-w-0"><Link href={`/admin/customers/${invoice.user.id}`} className="block truncate text-xs font-semibold text-ink hover:text-brand">{invoice.user.name}</Link><p className="truncate text-[10px] text-muted">{invoice.user.email}</p></div>
                <div className="text-xs text-muted"><span className="lg:hidden">Issued: </span>{formatDate(invoice.issuedAt)}</div>
                <div><StatusBadge status={invoice.status} label={titleCase(invoice.status)} /></div>
                <div className="text-xs text-muted">{invoice.currency} <span className="text-[10px]">@ {Number(invoice.exchangeRate).toFixed(3)}</span></div>
                <div className="text-sm font-bold text-ink lg:text-right">{formatMoney(Number(invoice.total), invoice.currency as CurrencyCode)}<span className="block text-[10px] font-normal text-muted">base {formatMoney(Number(invoice.baseTotalUsd), 'USD')}</span></div>
                <Link href={`/dashboard/invoices/${invoice.id}`} className="text-xs font-bold text-brand hover:underline lg:text-right" aria-label={`View invoice ${invoice.invoiceNumber}`}><ArrowRight className="h-4 w-4" /></Link>
              </div>
            ))}
          </div>
        </div>
      )}
      <Pagination page={page} pages={totalPages(total)} basePath="/admin/invoices" params={{ status: filter === 'ALL' ? undefined : filter }} />
    </div>
  );
}
