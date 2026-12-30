import Link from 'next/link';
import { redirect } from 'next/navigation';
import type { Metadata } from 'next';
import { ArrowRight, FileText } from 'lucide-react';
import { ButtonLink, EmptyState, PageHeader, StatusBadge } from '@/components/ui';
import { getViewer } from '@/lib/auth';
import type { CurrencyCode } from '@/lib/constants';
import { formatDate, formatMoney, titleCase } from '@/lib/format';
import { prisma } from '@/lib/prisma';
import { parsePageParams } from '@/lib/pagination';
import { Pagination } from '@/components/pagination';
import { cn } from '@/lib/utils';

export const dynamic = 'force-dynamic';
export const metadata: Metadata = { title: 'Invoices' };

const FILTERS = [
  { key: 'all', label: 'All' },
  { key: 'unpaid', label: 'Unpaid' },
  { key: 'paid', label: 'Paid' },
];

export default async function InvoicesPage({ searchParams }: { searchParams: Promise<{ status?: string; page?: string }> }) {
  const viewer = await getViewer();
  if (!viewer) redirect('/login?next=/dashboard/invoices');
  const { status, page: pageParam } = await searchParams;
  const { page, limit, skip, totalPages } = parsePageParams({ page: pageParam }, { defaultLimit: 25 });
  const filter = ['all', 'unpaid', 'paid'].includes(status ?? '') ? (status as string) : 'all';
  const where = {
    userId: viewer.id,
    ...(filter === 'unpaid' ? { status: { in: ['OPEN', 'OVERDUE'] as ('OPEN' | 'OVERDUE')[] } } : filter === 'paid' ? { status: 'PAID' as const } : {}),
  };
  const [invoices, counts] = await Promise.all([
    prisma.invoice.findMany({ where, orderBy: { issuedAt: 'desc' }, skip, take: limit }),
    Promise.all([
      prisma.invoice.count({ where: { userId: viewer.id } }),
      prisma.invoice.count({ where: { userId: viewer.id, status: { in: ['OPEN', 'OVERDUE'] } } }),
      prisma.invoice.count({ where: { userId: viewer.id, status: 'PAID' } }),
    ]),
  ]);
  const countMap: Record<string, number> = { all: counts[0], unpaid: counts[1], paid: counts[2] };

  return (
    <div>
      <PageHeader title="Invoices" description="Every invoice keeps the currency, exchange rate and prices that were fixed when the order was placed. Paid invoices can be printed or saved as PDF from the invoice page." />

      <div className="mb-5 flex flex-wrap gap-2">
        {FILTERS.map((item) => (
          <Link key={item.key} href={item.key === 'all' ? '/dashboard/invoices' : `/dashboard/invoices?status=${item.key}`} className={cn('inline-flex h-9 items-center gap-1.5 rounded-xl border px-3.5 text-xs font-bold transition', filter === item.key ? 'border-brand bg-brand text-brand-ink' : 'border-line bg-card text-muted hover:border-brand/40 hover:text-ink')}>
            {item.label}
            <span className={cn('rounded-full px-1.5 py-0.5 text-[10px] font-extrabold', filter === item.key ? 'bg-brand-ink/15 text-brand-ink' : 'bg-elevated text-muted')}>{countMap[item.key]}</span>
          </Link>
        ))}
      </div>

      {invoices.length === 0 ? (
        <div className="card-base">
          <EmptyState icon={FileText} title={filter === 'all' ? 'No invoices yet' : `No ${filter} invoices`} description="Invoices are generated automatically for every order, renewal and wallet top-up. They appear here with the original transaction currency." action={<ButtonLink href="/pricing" size="md">Browse plans <ArrowRight className="h-4 w-4" /></ButtonLink>} />
        </div>
      ) : (
        <div className="card-base overflow-hidden">
          <div className="hidden grid-cols-[1.2fr_1fr_0.9fr_0.8fr_0.8fr_auto] gap-3 border-b border-line bg-elevated/40 px-5 py-3 text-[10px] font-bold uppercase tracking-wider text-muted lg:grid">
            <span>Invoice</span><span>Issued</span><span>Due</span><span>Status</span><span className="text-right">Total</span><span className="w-16" />
          </div>
          <div className="divide-y divide-line">
            {invoices.map((invoice) => {
              const overdue = ['OPEN', 'OVERDUE'].includes(invoice.status) && invoice.dueAt < new Date();
              return (
                <div key={invoice.id} className="grid gap-x-3 gap-y-2 px-5 py-4 transition hover:bg-elevated/30 lg:grid-cols-[1.2fr_1fr_0.9fr_0.8fr_0.8fr_auto] lg:items-center">
                  <div className="flex items-center gap-2.5">
                    <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg border border-line bg-elevated text-brand"><FileText className="h-3.5 w-3.5" /></span>
                    <div>
                      <p className="font-mono text-xs font-bold text-ink">{invoice.invoiceNumber}</p>
                      <p className="text-[10px] text-muted">Billed in {invoice.currency}</p>
                    </div>
                  </div>
                  <div className="text-xs text-muted"><span className="lg:hidden">Issued: </span>{formatDate(invoice.issuedAt)}</div>
                  <div className="text-xs text-muted"><span className="lg:hidden">Due: </span>{formatDate(invoice.dueAt)}</div>
                  <div className="flex items-center gap-2"><StatusBadge status={invoice.status} label={titleCase(invoice.status)} />{overdue && <span className="text-[10px] font-bold text-danger">Overdue</span>}</div>
                  <div className="text-sm font-bold text-ink lg:text-right">{formatMoney(Number(invoice.total), invoice.currency as CurrencyCode)}</div>
                  <div className="lg:w-16 lg:text-right">
                    <Link href={`/dashboard/invoices/${invoice.id}`} className="inline-flex items-center gap-1 text-xs font-bold text-brand hover:underline">View <ArrowRight className="h-3.5 w-3.5" /></Link>
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      )}
      <Pagination page={page} pages={totalPages(counts[0])} basePath="/dashboard/invoices" params={{ status: filter === 'all' ? undefined : filter }} />
    </div>
  );
}
