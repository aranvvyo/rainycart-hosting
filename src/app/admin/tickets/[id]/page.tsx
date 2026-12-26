import Link from 'next/link';
import { notFound } from 'next/navigation';
import type { Metadata } from 'next';
import { ArrowLeft, Headset, ShieldCheck } from 'lucide-react';
import { AdminTicketPanel } from '@/components/admin/admin-actions';
import { Badge, PageHeader, StatusBadge } from '@/components/ui';
import { canViewSection, requireAdminPage } from '@/lib/admin';
import { formatDateTime } from '@/lib/format';
import { prisma } from '@/lib/prisma';
import { cn } from '@/lib/utils';

export const dynamic = 'force-dynamic';
export const metadata: Metadata = { title: 'Admin Ticket' };

export default async function AdminTicketDetailPage({ params }: { params: Promise<{ id: string }> }) {
  const viewer = await requireAdminPage();
  if (!canViewSection(viewer, 'tickets')) notFound();
  const { id } = await params;
  const ticket = await prisma.supportTicket.findUnique({
    where: { id },
    include: {
      user: { select: { id: true, name: true, email: true, status: true } },
      assignedTo: { select: { name: true } },
      messages: { orderBy: { createdAt: 'asc' }, select: { id: true, body: true, isStaff: true, isInternal: true, createdAt: true, attachmentName: true, attachmentMime: true, attachmentSize: true, user: { select: { name: true, id: true } } } },
    },
  });
  if (!ticket) notFound();
  const [service, staff] = await Promise.all([
    ticket.serviceId ? prisma.hostingService.findUnique({ where: { id: ticket.serviceId }, select: { id: true, name: true, status: true, orderId: true } }) : null,
    prisma.user.findMany({ where: { status: 'ACTIVE', role: { isStaff: true } }, select: { id: true, name: true, role: { select: { name: true } } }, orderBy: { name: 'asc' } }),
  ]);

  return (
    <div>
      <Link href="/admin/tickets" className="mb-4 inline-flex items-center gap-1.5 text-sm font-semibold text-muted transition hover:text-ink"><ArrowLeft className="h-4 w-4" /> All tickets</Link>
      <PageHeader eyebrow="Support ticket" title={ticket.subject} description={`${ticket.ticketNumber} · opened by ${ticket.user.name} (${ticket.user.email}) · ${formatDateTime(ticket.createdAt)}`}>
        <div className="mt-3 flex flex-wrap items-center gap-2">
          <StatusBadge status={ticket.status} />
          <Badge variant={ticket.priority === 'URGENT' || ticket.priority === 'HIGH' ? 'warning' : 'outline'}>{ticket.priority}</Badge>
          <Badge variant="outline">{ticket.department}</Badge>
          <Badge variant={ticket.user.status === 'ACTIVE' ? 'success' : 'danger'}>Customer {ticket.user.status}</Badge>
          {ticket.assignedTo && <Badge variant="outline">Assigned to {ticket.assignedTo.name}</Badge>}
          {service && <Link href={service.orderId ? `/admin/orders/${service.orderId}` : `/admin/customers/${ticket.user.id}`} className="text-xs font-bold text-brand hover:underline">Service: {service.name} ({service.status})</Link>}
        </div>
      </PageHeader>

      <div className="grid gap-6 xl:grid-cols-[1.2fr_0.8fr]">
        <div className="space-y-4">
          {ticket.messages.map((message) => (
            <article key={message.id} className={cn('rounded-2xl border p-4 sm:p-5', message.isInternal ? 'border-warning/35 bg-warning/5' : message.isStaff ? 'border-brand/25 bg-brand-soft/30' : 'border-line bg-card shadow-soft')}>
              <div className="mb-2.5 flex flex-wrap items-center justify-between gap-2">
                <span className="flex items-center gap-2 text-xs font-bold text-ink">
                  <span className={cn('flex h-7 w-7 items-center justify-center rounded-lg', message.isInternal ? 'bg-warning/15 text-warning' : message.isStaff ? 'bg-brand text-brand-ink' : 'bg-elevated text-muted')}>{message.isStaff ? <Headset className="h-3.5 w-3.5" /> : (message.user?.name?.charAt(0).toUpperCase() ?? 'C')}</span>
                  {message.isStaff ? `${message.user?.name || 'Staff'} · Swappy team` : `${ticket.user.name} · Customer`}
                  {message.isStaff && <Badge variant="success" className="px-1.5 py-0.5">Staff</Badge>}
                  {message.isInternal && <Badge variant="warning" className="px-1.5 py-0.5">Internal note · hidden from customer</Badge>}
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
        </div>
        <aside className="space-y-4">
          <AdminTicketPanel ticketId={ticket.id} status={ticket.status} priority={ticket.priority} assignedToId={ticket.assignedToId} staff={staff.map((member) => ({ id: member.id, name: member.name, role: member.role.name }))} />
          <div className="flex items-start gap-2.5 rounded-2xl border border-line bg-card p-4 text-[11px] leading-relaxed text-muted shadow-soft">
            <ShieldCheck className="mt-0.5 h-4 w-4 shrink-0 text-brand" />
            Ticket replies are saved to the message history and the customer receives a notification. Staff actions are recorded in the audit log.
          </div>
        </aside>
      </div>
    </div>
  );
}
