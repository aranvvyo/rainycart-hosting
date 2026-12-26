import 'server-only';
import type { BackgroundJob } from '@prisma/client';
import { prisma } from './prisma';
import { provisionOrder, ProvisioningError } from './provisioning';
import { notifyStaff } from './notifications';

async function processJob(job: BackgroundJob): Promise<unknown> {
  const payload = (job.payload ?? {}) as Record<string, unknown>;
  switch (job.type) {
    case 'PROVISION_ORDER': {
      if (!payload.orderId) throw new ProvisioningError('Job is missing orderId.', false);
      return provisionOrder(String(payload.orderId));
    }
    case 'SYNC_SERVICE': {
      if (!payload.serviceId) throw new ProvisioningError('Job is missing serviceId.', false);
      const { syncServiceFromPanel } = await import('./provisioning/pterodactyl');
      return syncServiceFromPanel(String(payload.serviceId));
    }
    case 'SYNC_ALL_SERVICES': {
      const { syncAllPterodactylServices } = await import('./provisioning/pterodactyl');
      return syncAllPterodactylServices();
    }
    case 'RECONCILE_PAYMENTS': {
      const { reconcilePendingPayments } = await import('./payments/service');
      return reconcilePendingPayments();
    }
    case 'RENEWAL_CYCLE': {
      const { processRenewalCycle } = await import('./renewals-cron');
      return processRenewalCycle();
    }
    case 'RETRY_WEBHOOKS': {
      const { retryFailedWebhooks } = await import('./payments/service');
      return retryFailedWebhooks();
    }
    case 'SYNC_RESELLERS': {
      const { syncResellerProfit } = await import('./reseller');
      return syncResellerProfit();
    }
    case 'SEND_EMAIL': {
      if (!payload.to || !payload.subject || !payload.html) throw new ProvisioningError('Email job is missing required fields.', false);
      const { sendEmail } = await import('./email');
      const delivery = await sendEmail({
        to: String(payload.to),
        subject: String(payload.subject),
        html: String(payload.html),
        text: payload.text ? String(payload.text) : undefined,
        idempotencyKey: typeof payload.idempotencyKey === 'string' ? payload.idempotencyKey : undefined,
      });
      if (!delivery.delivered) {
        // Permanent configuration/sender rejections should not retry forever; temporary errors use the job retry schedule.
        const permanent = ['not_configured', 'invalid_api_key', 'invalid_sender', 'provider_rejected', 'invalid_response'].includes(delivery.failureType ?? '');
        throw new ProvisioningError(delivery.error ?? 'Email delivery failed.', !permanent);
      }
      return delivery;
    }
    case 'CLEANUP': {
      const now = Date.now();
      const { cleanupExpiredOtps } = await import('./otp');
      const [sessions, logs, notifications, otps] = await Promise.all([
        prisma.session.deleteMany({ where: { expiresAt: { lt: new Date(now - 7 * 86400000) } } }),
        prisma.apiLog.deleteMany({ where: { createdAt: { lt: new Date(now - 90 * 86400000) } } }),
        prisma.notification.deleteMany({ where: { readAt: { not: null }, createdAt: { lt: new Date(now - 90 * 86400000) } } }),
        cleanupExpiredOtps(),
      ]);
      return { sessionsDeleted: sessions.count, apiLogsDeleted: logs.count, notificationsDeleted: notifications.count, otpsDeleted: otps };
    }
    default:
      throw new ProvisioningError(`Unknown job type: ${job.type}`, false);
  }
}

/** Backoff schedule: 30s, 60s, 120s, 240s ... capped at 1 hour. */
export function retryDelayMs(attempts: number): number {
  const exponent = Math.max(0, attempts - 1);
  return Math.min(3600, 30 * 2 ** exponent) * 1000;
}

/**
 * Claims and processes pending background jobs. Uses FOR UPDATE SKIP LOCKED so multiple
 * workers (Docker worker, cron route, or inline after-payment) never process the same job twice.
 * Jobs that exhaust retries move to the dead-letter state (FAILED + deadLetterAt) and alert staff.
 */
export async function runJobs(options: { limit?: number } = {}): Promise<{ processed: number; failed: number; results: unknown[] }> {
  const limit = Math.min(20, Math.max(1, options.limit ?? 5));
  const claimedIds = await prisma.$transaction(async (tx) => {
    // Recover jobs stuck in PROCESSING after a worker crash/restart.
    await tx.$executeRaw`UPDATE "BackgroundJob" SET status = 'PENDING', "lockedAt" = NULL
      WHERE status = 'PROCESSING' AND "lockedAt" < NOW() - INTERVAL '10 minutes'`;
    const rows = await tx.$queryRaw<{ id: string }[]>`
      SELECT id FROM "BackgroundJob"
      WHERE status = 'PENDING' AND "availableAt" <= NOW()
      ORDER BY "availableAt" ASC
      LIMIT ${limit}
      FOR UPDATE SKIP LOCKED`;
    const ids = rows.map((r) => r.id);
    if (ids.length === 0) return ids;
    await tx.backgroundJob.updateMany({
      where: { id: { in: ids } },
      data: { status: 'PROCESSING', lockedAt: new Date(), attempts: { increment: 1 } },
    });
    return ids;
  });

  let processed = 0;
  let failed = 0;
  const results: unknown[] = [];

  for (const id of claimedIds) {
    const job = await prisma.backgroundJob.findUnique({ where: { id } });
    if (!job) continue;
    try {
      const result = await processJob(job);
      await prisma.backgroundJob.update({
        where: { id: job.id },
        data: { status: 'DONE', result: JSON.parse(JSON.stringify(result ?? {})) as object, error: null, lockedAt: null, deadLetterAt: null },
      });
      results.push({ jobId: job.id, type: job.type, ok: true, result });
      processed += 1;
      console.log(JSON.stringify({ level: 'info', component: 'worker', event: 'job.done', jobId: job.id, type: job.type, attempts: job.attempts }));
    } catch (error) {
      const message = error instanceof Error ? error.message : 'Job failed';
      const retryable = error instanceof ProvisioningError ? error.retryable : true;
      const canRetry = retryable && job.attempts < job.maxAttempts;
      const availableAt = canRetry ? new Date(Date.now() + retryDelayMs(job.attempts)) : job.availableAt;
      await prisma.backgroundJob.update({
        where: { id: job.id },
        data: {
          status: canRetry ? 'PENDING' : 'FAILED',
          error: message.slice(0, 2000),
          availableAt,
          lockedAt: null,
          deadLetterAt: canRetry ? null : new Date(),
        },
      });
      if (!canRetry) {
        await notifyStaff({
          title: 'Background job failed permanently',
          body: `${job.type} job ${job.id} failed after ${job.attempts} attempt(s): ${message.slice(0, 300)}`,
          type: 'ERROR',
          link: '/admin/orders',
        }).catch(() => null);
      }
      console.log(JSON.stringify({ level: canRetry ? 'warn' : 'error', component: 'worker', event: canRetry ? 'job.retry_scheduled' : 'job.dead_letter', jobId: job.id, type: job.type, attempts: job.attempts, error: message.slice(0, 300) }));
      results.push({ jobId: job.id, type: job.type, ok: false, error: message, willRetry: canRetry });
      failed += 1;
    }
  }
  return { processed, failed, results };
}

/**
 * Adds a job to the DB queue. When idempotencyKey is given, repeated enqueues of the same
 * logical job return the existing row instead of creating duplicates.
 */
export async function enqueueJob(
  type: string,
  payload: Record<string, unknown>,
  createdById?: string | null,
  options: { idempotencyKey?: string | null; maxAttempts?: number } = {}
) {
  const idempotencyKey = options.idempotencyKey ?? null;
  if (idempotencyKey) {
    const existing = await prisma.backgroundJob.findUnique({ where: { idempotencyKey } });
    if (existing) return existing;
  }
  try {
    return await prisma.backgroundJob.create({
      data: {
        type,
        payload: payload as object,
        createdById: createdById ?? null,
        idempotencyKey,
        maxAttempts: options.maxAttempts ?? 5,
      },
    });
  } catch (error) {
    if (idempotencyKey && error && typeof error === 'object' && 'code' in error && (error as { code?: string }).code === 'P2002') {
      const existing = await prisma.backgroundJob.findUnique({ where: { idempotencyKey } });
      if (existing) return existing;
    }
    throw error;
  }
}

/** Re-queues a dead-letter/failed job. Keeps audit-friendly attempt counts and clears the dead-letter mark. */
export async function retryJob(jobId: string): Promise<BackgroundJob> {
  const job = await prisma.backgroundJob.findUnique({ where: { id: jobId } });
  if (!job) throw new ProvisioningError('Job not found.', false);
  if (job.status === 'PROCESSING') throw new ProvisioningError('Job is currently running.', false);
  return prisma.backgroundJob.update({
    where: { id: jobId },
    data: {
      status: 'PENDING',
      attempts: 0,
      maxAttempts: Math.max(3, job.maxAttempts),
      availableAt: new Date(),
      lockedAt: null,
      deadLetterAt: null,
      error: null,
    },
  });
}

function bucket(date: Date, minutes: number): string {
  const span = minutes * 60 * 1000;
  return new Date(Math.floor(date.getTime() / span) * span).toISOString();
}

/**
 * Schedules periodic maintenance jobs idempotently. Safe to call from every worker poll and cron run.
 * Returns the jobs that were created (duplicates are skipped via unique idempotency keys).
 */
export async function ensurePeriodicJobs(now = new Date()): Promise<{ created: string[] }> {
  const created: string[] = [];
  const schedule: { type: string; key: string; minutes: number; payload?: Record<string, unknown> }[] = [
    { type: 'RECONCILE_PAYMENTS', key: `periodic:reconcile:${bucket(now, 10)}`, minutes: 10 },
    { type: 'SYNC_ALL_SERVICES', key: `periodic:sync-services:${bucket(now, 15)}`, minutes: 15 },
    { type: 'RETRY_WEBHOOKS', key: `periodic:webhooks:${bucket(now, 15)}`, minutes: 15 },
    { type: 'SYNC_RESELLERS', key: `periodic:resellers:${bucket(now, 60)}`, minutes: 60 },
    { type: 'RENEWAL_CYCLE', key: `periodic:renewals:${bucket(now, 60)}`, minutes: 60 },
    { type: 'CLEANUP', key: `periodic:cleanup:${bucket(now, 1440)}`, minutes: 1440 },
  ];
  for (const item of schedule) {
    const existing = await prisma.backgroundJob.findUnique({ where: { idempotencyKey: item.key } });
    if (existing) continue;
    try {
      await prisma.backgroundJob.create({
        data: { type: item.type, payload: (item.payload ?? {}) as object, idempotencyKey: item.key, maxAttempts: 3 },
      });
      created.push(item.type);
    } catch {
      /* another worker created it first */
    }
  }
  return { created };
}
