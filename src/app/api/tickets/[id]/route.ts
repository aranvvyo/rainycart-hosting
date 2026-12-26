import { NextRequest } from 'next/server';
import { z } from 'zod';
import { getCurrentUser, verifyCsrf } from '@/lib/auth';
import { audit, fail, getClientIp, ok, rateLimit, tooMany } from '@/lib/http';
import { notifyStaff } from '@/lib/notifications';
import { prisma } from '@/lib/prisma';
import { parseTicketAttachment } from '@/lib/ticket-files';

export const dynamic = 'force-dynamic';

const schema = z.object({
  action: z.enum(['reply', 'close']),
  message: z.string().trim().max(5000).optional(),
  attachment: z.unknown().optional(),
});

export async function POST(request: NextRequest, context: { params: Promise<{ id: string }> }) {
  const user = await getCurrentUser();
  if (!user) return fail('Sign in first.', 401);
  if (!verifyCsrf(request)) return fail('Cross-site request blocked.', 403);
  const { id } = await context.params;
  const limited = await rateLimit(`ticket-reply:${user.id}`, 30, 5 * 60 * 1000);
  if (!limited.allowed) return tooMany(limited.retryAfter);
  const ticket = await prisma.supportTicket.findFirst({ where: { id, userId: user.id } });
  if (!ticket) return fail('Ticket not found.', 404);
  if (ticket.status === 'CLOSED') return fail('This ticket is closed. Open a new ticket for further help.', 409);
  const parsed = schema.safeParse(await request.json().catch(() => null));
  if (!parsed.success) return fail('Invalid request.', 422);

  if (parsed.data.action === 'close') {
    await prisma.supportTicket.update({ where: { id: ticket.id }, data: { status: 'CLOSED' } });
    await audit({ userId: user.id, action: 'ticket.closed', entity: 'SupportTicket', entityId: ticket.id, ip: getClientIp(request) });
    return ok({ closed: true });
  }

  const body = parsed.data.message?.trim() ?? '';
  if (body.length < 2) return fail('Write a reply before sending.', 422);
  let attachment;
  try {
    attachment = parseTicketAttachment(parsed.data.attachment);
  } catch (error) {
    return fail(error instanceof Error ? error.message : 'Invalid attachment.', 422);
  }
  await prisma.$transaction([
    prisma.ticketMessage.create({ data: { ticketId: ticket.id, userId: user.id, isStaff: false, isInternal: false, body, ...(attachment ? { attachmentName: attachment.name, attachmentMime: attachment.mime, attachmentSize: attachment.size, attachmentData: new Uint8Array(attachment.data) } : {}) } }),
    prisma.supportTicket.update({ where: { id: ticket.id }, data: { status: 'OPEN' } }),
  ]);
  if (ticket.assignedToId) {
    await prisma.notification.create({
      data: { userId: ticket.assignedToId, title: `Reply on ${ticket.ticketNumber}`, body: `${user.name} replied to "${ticket.subject}".`, type: 'INFO', link: `/admin/tickets/${ticket.id}` },
    });
  } else {
    await notifyStaff({ title: `Reply on ${ticket.ticketNumber}`, body: `${user.name} replied to "${ticket.subject}".`, type: 'INFO', link: `/admin/tickets/${ticket.id}` });
  }
  await audit({ userId: user.id, action: 'ticket.reply', entity: 'SupportTicket', entityId: ticket.id, ip: getClientIp(request) });
  return ok({ replied: true });
}
