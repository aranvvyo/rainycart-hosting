import 'server-only';
import type { BackgroundJob } from '@prisma/client';
import { prisma } from './prisma';
import { provisionOrder, ProvisioningError } from './provisioning';

async function processJob(job: BackgroundJob): Promise<unknown> {
  switch (job.type) {
    case 'PROVISION_ORDER': {
      const payload = job.payload as { orderId?: string };
      if (!payload.orderId) throw new ProvisioningError('Job is missing orderId.', false);
      return provisionOrder(payload.orderId);
    }
    default:
      throw new ProvisioningError(`Unknown job type: ${job.type}`, false);
  }
}

/**
 * Claims and processes pending background jobs. Uses FOR UPDATE SKIP LOCKED so multiple
 * workers (Docker worker service, cron route, or inline after-payment) never process the same job twice.
 */
export async function runJobs(options: { limit?: number } = {}): Promise<{ processed: number; failed: number; results: unknown[] }> {
  const limit = Math.min(20, Math.max(1, options.limit ?? 5));
  const claimedIds = await prisma.$transaction(async (tx) => {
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
        data: { status: 'DONE', result: JSON.parse(JSON.stringify(result ?? {})) as object, error: null },
      });
      results.push({ jobId: job.id, ok: true, result });
      processed += 1;
    } catch (error) {
      const message = error instanceof Error ? error.message : 'Job failed';
      const retryable = error instanceof ProvisioningError ? error.retryable : true;
      const canRetry = retryable && job.attempts < job.maxAttempts;
      await prisma.backgroundJob.update({
        where: { id: job.id },
        data: {
          status: canRetry ? 'PENDING' : 'FAILED',
          error: message.slice(0, 2000),
          availableAt: canRetry ? new Date(Date.now() + Math.min(300, 30 * job.attempts) * 1000) : job.availableAt,
          lockedAt: null,
        },
      });
      results.push({ jobId: job.id, ok: false, error: message, willRetry: canRetry });
      failed += 1;
    }
  }
  return { processed, failed, results };
}

export async function enqueueJob(type: string, payload: Record<string, unknown>, createdById?: string | null) {
  return prisma.backgroundJob.findFirst({ where: { type, status: { in: ['PENDING', 'PROCESSING'] } } }).then((existing) => {
    if (existing) return existing;
    return prisma.backgroundJob.create({ data: { type, payload: payload as object, createdById: createdById ?? null } });
  });
}
