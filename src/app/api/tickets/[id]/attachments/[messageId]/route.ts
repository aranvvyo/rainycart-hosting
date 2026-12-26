import { NextRequest, NextResponse } from 'next/server';
import { can, getCurrentUser } from '@/lib/auth';
import { fail } from '@/lib/http';
import { prisma } from '@/lib/prisma';
import { attachmentFileName } from '@/lib/ticket-files';

export const dynamic = 'force-dynamic';

/** Streams a ticket attachment only to the ticket owner or staff with tickets.manage. Internal notes stay staff-only. */
export async function GET(_request: NextRequest, context: { params: Promise<{ id: string; messageId: string }> }) {
  const user = await getCurrentUser();
  if (!user) return fail('Sign in first.', 401);
  const { id, messageId } = await context.params;
  const ticket = await prisma.supportTicket.findUnique({ where: { id }, select: { id: true, userId: true } });
  if (!ticket) return fail('Ticket not found.', 404);
  const isOwner = ticket.userId === user.id;
  const isStaff = can(user, 'tickets.manage');
  if (!isOwner && !isStaff) return fail('Ticket not found.', 404);
  const message = await prisma.ticketMessage.findFirst({
    where: { id: messageId, ticketId: ticket.id, attachmentData: { not: null } },
    select: { attachmentName: true, attachmentMime: true, attachmentData: true, isInternal: true },
  });
  if (!message || !message.attachmentData) return fail('Attachment not found.', 404);
  if (message.isInternal && !isStaff) return fail('Attachment not found.', 404);
  const data = Buffer.from(message.attachmentData);
  return new NextResponse(data, {
    status: 200,
    headers: {
      'Content-Type': message.attachmentMime || 'application/octet-stream',
      'Content-Length': String(data.length),
      'Content-Disposition': `attachment; filename="${attachmentFileName(message.attachmentName)}"`,
      'Cache-Control': 'private, no-store',
      'X-Content-Type-Options': 'nosniff',
    },
  });
}
