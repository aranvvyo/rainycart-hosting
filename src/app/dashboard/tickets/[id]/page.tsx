import Link from 'next/link';
import { notFound, redirect } from 'next/navigation';
import type { Metadata } from 'next';
import { ArrowLeft, Headset, ShieldCheck } from 'lucide-react';
import { TicketReplyForm } from '@/components/tickets-client';
import { Badge, StatusBadge } from '@/components/ui';
import { getViewer } from '@/lib/auth';
import { formatDateTime } from '@/lib/format';
import { prisma } from '@/lib/prisma';
import { cn } from '@/lib/utils';

export const dynamic = 'force-dynamic';
export const metadata: Metadata = { title: 'Support Ticket' };

export default async function TicketDetailPage({ params }: { params: Promise<{ id: string }> }) {
  const viewer = await getViewer();
  if (!viewer) redirect('/login');
  const { id } = await params;
  const ticket = await prisma.supportTicket.findFirst({
    where: { id, userId: viewer.id },
    include: {
      messages: {
        where: { isInternal: false },
        orderBy: { createdAt: 'asc' },
        select: { id: true, body: true, isStaff: true, createdAt: true, attachmentName: true, attachmentMime: true, attachmentSize: true, user: { select: { name: true, role: { select: { name: true } } } } },
      },
    },
  });
  if (!ticket) notFound();
  const service = ticket.serviceId ? await prisma.hostingService.findFirst({ where: { id: ticket.serviceId, userId: viewer.id }, select: { id: true, name: true } }) : null;

  return (
    <div>
      <Link href="/dashboard/tickets" className="mb-4 inline-flex items-center gap-1.5 text-sm font-semibold text-muted transition hover:text-ink"><ArrowLeft className="h-4 w-4" /> All tickets</Link>
      <div className="mb-6 flex flex-col gap-4 sm:flex-row sm:items-start sm:justify-between">
        <div>
          <div className="mb-2 flex flex-wrap items-center gap-2">
            <StatusBadge status={ticket.status} />
            <Badge variant="outline">{ticket.department}</Badge>
            <Badge variant={ticket.priority === 'URGENT' || ticket.priority === 'HIGH' ? 'warning' : 'outline'}>{ticket.priority}</Badge>
          </div>
          <h1 className="font-display text-2xl font-extrabold tracking-[-0.035em] text-ink">{ticket.subject}</h1>
          <p className="mt-1.5 font-mono text-xs text-muted">{ticket.ticketNumber} · opened {formatDateTime(ticket.createdAt)}{service ? ` · ${service.name}` : ''}</p>
        </div>
        {service && <Link href={`/dashboard/services/${service.id}`} className="inline-flex h-9 items-center rounded-xl border border-line bg-card px-3.5 text-xs font-bold text-ink transition hover:border-brand/40">View service</Link>}
      </div>

      <div className="grid gap-6 xl:grid-cols-[1.3fr_0.7fr]">
        <div className="space-y-4">
          {ticket.messages.map((message) => (
            <article key={message.id} className={cn('rounded-2xl border p-4 sm:p-5', message.isStaff ? 'border-brand/25 bg-brand-soft/30' : 'border-line bg-card shadow-soft')}>
              <div className="mb-2.5 flex flex-wrap items-center justify-between gap-2">
                <span className="flex items-center gap-2 text-xs font-bold text-ink">
                  <span className={cn('flex h-7 w-7 items-center justify-center rounded-lg', message.isStaff ? 'bg-brand text-brand-ink' : 'bg-elevated text-muted')}>{message.isStaff ? <Headset className="h-3.5 w-3.5" /> : (message.user?.name?.charAt(0).toUpperCase() ?? 'Y')}</span>
                  {message.isStaff ? `${message.user?.name || 'Swappy Support'} · Support team` : 'You'}
                  {message.isStaff && <Badge variant="success" className="px-1.5 py-0.5">Staff</Badge>}
                </span>
                <span className="text-[10px] text-muted">{formatDateTime(message.createdAt)}</span>
              </div>
              <p className="whitespace-pre-wrap break-words text-sm leading-relaxed text-ink/90">{message.body}</p>
              {message.attachmentName && (
                <a href={`/api/tickets/${ticket.id}/attachments/${message.id}`} className="mt-3 inline-flex items-center gap-1.5 rounded-lg border border-line bg-elevated/50 px-3 py-1.5 text-xs font-bold text-brand hover:border-brand/40" download>
                  Attachment: {message.attachmentName}{message.attachmentSize ? ` (${Math.max(1, Math.round(message.attachmentSize / 1024))} KB)` : ''}
                </a>
              )}
            </article>
          ))}
          <TicketReplyForm ticketId={ticket.id} closed={ticket.status === 'CLOSED'} />
        </div>
        <aside className="space-y-4">
          <div className="card-base p-5 text-xs leading-relaxed text-muted">
            <h2 className="font-display text-sm font-bold text-ink">Ticket details</h2>
            <dl className="mt-3 space-y-2.5">
              <div className="flex justify-between gap-3"><dt>Status</dt><dd className="font-semibold text-ink">{ticket.status}</dd></div>
              <div className="flex justify-between gap-3"><dt>Priority</dt><dd className="font-semibold text-ink">{ticket.priority}</dd></div>
              <div className="flex justify-between gap-3"><dt>Department</dt><dd className="font-semibold text-ink">{ticket.department}</dd></div>
              <div className="flex justify-between gap-3"><dt>Messages</dt><dd className="font-semibold text-ink">{ticket.messages.length}</dd></div>
              <div className="flex justify-between gap-3"><dt>Last update</dt><dd className="font-semibold text-ink">{formatDateTime(ticket.updatedAt)}</dd></div>
            </dl>
          </div>
          <div className="flex items-start gap-2.5 rounded-2xl border border-line bg-card p-4 text-[11px] leading-relaxed text-muted shadow-soft">
            <ShieldCheck className="mt-0.5 h-4 w-4 shrink-0 text-brand" />
            Ticket messages are visible to you and Swappy staff only. Never post passwords, API keys or payment secrets in a ticket.
          </div>
        </aside>
      </div>
    </div>
  );
}
