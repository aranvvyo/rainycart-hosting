import 'server-only';
import { prisma } from './prisma';
import { enqueueJob } from './jobs';
import type { EmailContent } from './email-templates';

/**
 * Queues a transactional email through the DB-backed worker so checkout and API responses
 * are never blocked by the email provider. OTP emails are sent directly instead (time-critical).
 */
export async function enqueueEmail(input: { to: string; content: EmailContent; idempotencyKey?: string | null }) {
  if (!input.to) return null;
  return enqueueJob(
    'SEND_EMAIL',
    { to: input.to, subject: input.content.subject, html: input.content.html, text: input.content.text, idempotencyKey: input.idempotencyKey ?? undefined },
    null,
    { idempotencyKey: input.idempotencyKey ? `email:${input.idempotencyKey}` : null, maxAttempts: 3 }
  ).catch(() => null);
}

export async function pendingEmailCount(): Promise<number> {
  return prisma.backgroundJob.count({ where: { type: 'SEND_EMAIL', status: { in: ['PENDING', 'PROCESSING'] } } });
}
