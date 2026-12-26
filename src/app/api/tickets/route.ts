import { NextRequest } from 'next/server';
import { z } from 'zod';
import { getCurrentUser, verifyCsrf } from '@/lib/auth';
import { audit, fail, getClientIp, ok, rateLimit, tooMany } from '@/lib/http';
import { notifyStaff } from '@/lib/notifications';
import { prisma } from '@/lib/prisma';
import { generateTicketNumber, TICKET_DEPARTMENTS, TICKET_PRIORITIES } from '@/lib/tickets';
import { parseTicketAttachment } from '@/lib/ticket-files';

export const dynamic = 'force-dynamic';

const schema = z.object({
  subject: z.string().trim().min(5, 'Subject must be at least 5 characters.').max(150),
  department: z.enum(TICKET_DEPARTMENTS),
  priority: z.enum(TICKET_PRIORITIES).default('MEDIUM'),
  serviceId: z.string().optional().nullable(),
  message: z.string().trim().min(10, 'Describe the issue in at least 10 characters.').max(5000),
  attachment: z.unknown().optional(),
});

export async function POST(request: NextRequest) {
  const user = await getCurrentUser();
  if (!user) return fail('Sign in to open a ticket.', 401);
  if (!verifyCsrf(request)) return fail('Cross-site request blocked.', 403);
  const limited = await rateLimit(`ticket-create:${user.id}`, 8, 15 * 60 * 1000);
  if (!limited.allowed) return tooMany(limited.retryAfter);
  const parsed = schema.safeParse(await request.json().catch(() => null));
  if (!parsed.success) return fail(parsed.error.issues[0]?.message ?? 'Check the ticket form.', 422);

  let serviceId: string | null = null;
  if (parsed.data.serviceId) {
    const owned = await prisma.hostingService.findFirst({ where: { id: parsed.data.serviceId, userId: user.id }, select: { id: true } });
    if (!owned) return fail('Selected service was not found.', 404);
    serviceId = owned.id;
  }

  let attachment;
  try {
    attachment = parseTicketAttachment(parsed.data.attachment);
  } catch (error) {
    return fail(error instanceof Error ? error.message : 'Invalid attachment.', 422);
  }
  const ticket = await prisma.supportTicket.create({
    data: {
      ticketNumber: generateTicketNumber(),
      userId: user.id,
      subject: parsed.data.subject,
      department: parsed.data.department,
      priority: parsed.data.priority,
      status: 'OPEN',
      serviceId,
      messages: { create: { userId: user.id, isStaff: false, body: parsed.data.message, ...(attachment ? { attachmentName: attachment.name, attachmentMime: attachment.mime, attachmentSize: attachment.size, attachmentData: new Uint8Array(attachment.data) } : {}) } },
    },
  });
  await notifyStaff({
    title: `New ticket · ${parsed.data.priority}`,
    body: `${user.name} opened "${ticket.subject}" (${ticket.ticketNumber}).`,
    type: 'INFO',
    link: `/admin/tickets/${ticket.id}`,
  });
  await audit({ userId: user.id, action: 'ticket.created', entity: 'SupportTicket', entityId: ticket.id, metadata: { ticketNumber: ticket.ticketNumber }, ip: getClientIp(request) });
  return ok({ id: ticket.id, ticketNumber: ticket.ticketNumber });
}
