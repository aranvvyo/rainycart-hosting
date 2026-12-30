import Link from 'next/link';
import type { Metadata } from 'next';
import { ArrowRight, LifeBuoy } from 'lucide-react';
import { Badge, EmptyState, PageHeader, StatusBadge } from '@/components/ui';
import { canViewSection, requireAdminPage } from '@/lib/admin';
import { relativeTime } from '@/lib/format';
import { prisma } from '@/lib/prisma';
import { parsePageParams } from '@/lib/pagination';
import { Pagination } from '@/components/pagination';
import { cn } from '@/lib/utils';

export const dynamic = 'force-dynamic';
export const metadata: Metadata = { title: 'Admin Support Tickets' };

const FILTERS = ['ALL', 'OPEN', 'PENDING', 'ANSWERED', 'CLOSED'];

export default async function AdminTicketsPage({ searchParams }: { searchParams: Promise<{ status?: string; page?: string }> }) {
  const viewer = await requireAdminPage();
  if (!canViewSection(viewer, 'tickets')) return <div className="card-base"><EmptyState icon={LifeBuoy} title="No access" description="Your role does not include tickets.manage." /></div>;
  const { status, page: pageParam } = await searchParams;
  const filter = status && FILTERS.includes(status) ? status : 'ALL';
  const where = filter !== 'ALL' ? { status: filter as 'OPEN' } : {};
  const { page, limit, skip, totalPages } = parsePageParams({ page: pageParam }, { defaultLimit: 25 });
  const [tickets, counts, total] = await Promise.all([
    prisma.supportTicket.findMany({ where, orderBy: [{ status: 'asc' }, { updatedAt: 'desc' }], skip, take: limit, include: { user: { select: { name: true, email: true } }, assignedTo: { select: { name: true } }, _count: { select: { messages: true } } } }),
    prisma.supportTicket.groupBy({ by: ['status'], _count: { _all: true } }),
    prisma.supportTicket.count({ where }),
  ]);
  const countMap = Object.fromEntries(counts.map((row) => [row.status, row._count._all]));
  return (
    <div>
      <PageHeader title="Support Tickets" description="Customer conversations across technical support, billing and sales. Open a ticket to read the history, reply as staff and manage status, priority and assignment." />
      <div className="mb-5 flex flex-wrap gap-2">
        {FILTERS.map((item) => (
          <Link key={item} href={item === 'ALL' ? '/admin/tickets' : `/admin/tickets?status=${item}`} className={cn('inline-flex h-9 items-center gap-1.5 rounded-xl border px-3 text-xs font-bold transition', filter === item ? 'border-brand bg-brand text-brand-ink' : 'border-line bg-card text-muted hover:border-brand/40 hover:text-ink')}>
            {item === 'ALL' ? 'All' : item.charAt(0) + item.slice(1).toLowerCase()}
            <span className={cn('rounded-full px-1.5 py-0.5 text-[10px] font-extrabold', filter === item ? 'bg-brand-ink/15' : 'bg-elevated text-muted')}>{item === 'ALL' ? counts.reduce((sum, row) => sum + row._count._all, 0) : countMap[item] ?? 0}</span>
          </Link>
        ))}
      </div>
      {tickets.length === 0 ? (
        <div className="card-base"><EmptyState icon={LifeBuoy} title="No tickets in this view" description="Customer tickets appear here as soon as they are opened." /></div>
      ) : (
        <div className="space-y-3">
          {tickets.map((ticket) => (
            <Link key={ticket.id} href={`/admin/tickets/${ticket.id}`} className="card-base flex flex-wrap items-center gap-x-4 gap-y-2 p-4 transition hover:border-brand/40 sm:p-5">
              <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl border border-line bg-elevated text-brand"><LifeBuoy className="h-4 w-4" /></span>
              <div className="min-w-0 flex-1">
                <div className="flex flex-wrap items-center gap-2"><p className="truncate text-sm font-bold text-ink">{ticket.subject}</p><StatusBadge status={ticket.status} /><Badge variant={ticket.priority === 'URGENT' || ticket.priority === 'HIGH' ? 'warning' : 'outline'}>{ticket.priority}</Badge></div>
                <p className="mt-1 truncate text-[11px] text-muted">{ticket.user.name} · {ticket.user.email} · {ticket.department} · {ticket._count.messages} message{ticket._count.messages === 1 ? '' : 's'} · {relativeTime(ticket.updatedAt)}</p>
              </div>
              <span className="hidden text-[11px] text-muted sm:block">{ticket.assignedTo ? `Assigned: ${ticket.assignedTo.name}` : 'Unassigned'}</span>
              <ArrowRight className="h-4 w-4 text-muted" />
            </Link>
          ))}
        </div>
      )}
      <Pagination page={page} pages={totalPages(total)} basePath="/admin/tickets" params={{ status: filter === 'ALL' ? undefined : filter }} />
    </div>
  );
}
