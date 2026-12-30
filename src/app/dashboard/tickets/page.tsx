import Link from 'next/link';
import { redirect } from 'next/navigation';
import type { Metadata } from 'next';
import { ArrowRight, LifeBuoy, PlusCircle } from 'lucide-react';
import { Badge, ButtonLink, EmptyState, PageHeader, StatusBadge } from '@/components/ui';
import { getViewer } from '@/lib/auth';
import { formatDateTime, relativeTime } from '@/lib/format';
import { prisma } from '@/lib/prisma';
import { parsePageParams } from '@/lib/pagination';
import { Pagination } from '@/components/pagination';

export const dynamic = 'force-dynamic';
export const metadata: Metadata = { title: 'Support Tickets' };
export default async function TicketsPage({ searchParams }: { searchParams: Promise<{ page?: string }> }) {
  const viewer = await getViewer();
  if (!viewer) redirect('/login?next=/dashboard/tickets');
  const { page: pageParam } = await searchParams;
  const { page, limit, skip, totalPages } = parsePageParams({ page: pageParam }, { defaultLimit: 25 });
  const where = { userId: viewer.id };
  const [tickets, total] = await Promise.all([
    prisma.supportTicket.findMany({ where, orderBy: { updatedAt: 'desc' }, skip, take: limit, include: { _count: { select: { messages: true } } } }),
    prisma.supportTicket.count({ where }),
  ]);

  return (
    <div>
      <PageHeader title="Support Tickets" description="Talk directly to our technical, billing and sales team. Every ticket keeps a complete message history and notifies staff when you reply." actions={<ButtonLink href="/dashboard/tickets/new" size="md"><PlusCircle className="h-4 w-4" /> New ticket</ButtonLink>} />
      {tickets.length === 0 ? (
        <div className="card-base"><EmptyState icon={LifeBuoy} title="No tickets yet" description="Questions about a VPS, RDP desktop, game server, invoice or migration? Open a ticket and we will get back to you." action={<ButtonLink href="/dashboard/tickets/new" size="lg">Open a ticket <ArrowRight className="h-4 w-4" /></ButtonLink>} /></div>
      ) : (
        <div className="card-base overflow-hidden">
          <div className="hidden grid-cols-[1.4fr_0.7fr_0.6fr_0.6fr_0.6fr_auto] gap-3 border-b border-line bg-elevated/40 px-5 py-3 text-[10px] font-bold uppercase tracking-wider text-muted lg:grid">
            <span>Ticket</span><span>Department</span><span>Priority</span><span>Status</span><span>Updated</span><span className="w-16" />
          </div>
          <div className="divide-y divide-line">
            {tickets.map((ticket) => (
              <Link key={ticket.id} href={`/dashboard/tickets/${ticket.id}`} className="grid gap-x-3 gap-y-2 px-5 py-4 transition hover:bg-elevated/30 lg:grid-cols-[1.4fr_0.7fr_0.6fr_0.6fr_0.6fr_auto] lg:items-center">
                <div className="min-w-0">
                  <p className="truncate text-sm font-bold text-ink">{ticket.subject}</p>
                  <p className="mt-0.5 font-mono text-[10px] text-muted">{ticket.ticketNumber} · {ticket._count.messages} message{ticket._count.messages === 1 ? '' : 's'}</p>
                </div>
                <div className="text-xs text-muted">{ticket.department}</div>
                <div><Badge variant={ticket.priority === 'URGENT' || ticket.priority === 'HIGH' ? 'warning' : 'outline'}>{ticket.priority}</Badge></div>
                <div><StatusBadge status={ticket.status} /></div>
                <div className="text-xs text-muted" title={formatDateTime(ticket.updatedAt)}>{relativeTime(ticket.updatedAt)}</div>
                <div className="flex items-center gap-1 text-xs font-bold text-brand lg:w-16 lg:justify-end">Open <ArrowRight className="h-3.5 w-3.5" /></div>
              </Link>
            ))}
          </div>
        </div>
      )}
      <Pagination page={page} pages={totalPages(total)} basePath="/dashboard/tickets" />
    </div>
  );
}
