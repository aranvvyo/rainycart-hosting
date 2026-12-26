import 'server-only';
import { prisma } from './prisma';
import { cacheStats, redisHealth } from './redis';
import { emailConfigured, emailProviderName } from './email';
import { getFamGatewayConfig, getNowPaymentsConfig } from './settings';

export interface ServiceHealthData {
  checkedAt: string;
  database: { ok: boolean; latencyMs: number | null; error: string | null };
  redis: { configured: boolean; reachable: boolean; circuitOpen: boolean; cache: ReturnType<typeof cacheStats> };
  email: { configured: boolean; provider: string };
  gateways: { famgateway: { enabled: boolean; configured: boolean }; nowpayments: { enabled: boolean; configured: boolean } };
  providers: { id: string; name: string; driver: string; isActive: boolean; priority: number; lastStatus: string | null; lastError: string | null; lastTestedAt: Date | null; responseTimeMs: number | null; successCount: number; errorCount: number; fallbackSupplierId: string | null }[];
  panels: { id: string; name: string; baseUrl: string; isActive: boolean; lastStatus: string | null; lastError: string | null; lastTestedAt: Date | null }[];
  provisioning: { totalPaidOrders: number; active: number; failed: number; inProgress: number; successRate: number | null; recentFailures: { id: string; orderNumber: string; error: string | null; updatedAt: Date }[] };
  jobs: { pending: number; processing: number; done: number; failed: number; deadLetter: number; recentFailed: { id: string; type: string; error: string | null; attempts: number; updatedAt: Date }[] };
  api: { calls24h: number; errors24h: number; errorRate: number | null; avgMs: number | null; slowestSource: { source: string; avgMs: number; calls: number } | null };
  webhooks: { received: number; processed: number; failed: number; invalidSignature: number; ignored: number; recentFailed: { id: string; provider: string; eventType: string | null; error: string | null; createdAt: Date }[] };
}

/** Collects real operational signals from the database and configured providers. Nothing is hardcoded. */
export async function getServiceHealth(): Promise<ServiceHealthData> {
  const since = new Date(Date.now() - 24 * 60 * 60 * 1000);
  const started = performance.now();
  let databaseOk = true;
  let databaseError: string | null = null;
  try {
    await prisma.$queryRaw`SELECT 1`;
  } catch (error) {
    databaseOk = false;
    databaseError = error instanceof Error ? error.message.slice(0, 300) : 'Database query failed.';
  }
  const latencyMs = Math.round((performance.now() - started) * 100) / 100;

  const [
    redis,
    fam,
    nowPayments,
    providers,
    panels,
    provisionCounts,
    recentFailures,
    jobCounts,
    recentFailedJobs,
    apiGroups,
    webhookCounts,
    recentFailedWebhooks,
  ] = await Promise.all([
    redisHealth().catch(() => ({ configured: false, reachable: false, circuitOpen: false })),
    getFamGatewayConfig().catch(() => ({ enabled: false, configured: false, apiKey: null })),
    getNowPaymentsConfig().catch(() => ({ enabled: false, configured: false, apiKey: null, ipnSecret: null })),
    prisma.supplier.findMany({
      orderBy: [{ priority: 'asc' }, { createdAt: 'asc' }],
      select: { id: true, name: true, driver: true, isActive: true, priority: true, lastStatus: true, lastError: true, lastTestedAt: true, responseTimeMs: true, successCount: true, errorCount: true, fallbackSupplierId: true },
    }).catch(() => []),
    prisma.pterodactylPanel.findMany({
      orderBy: { createdAt: 'asc' },
      select: { id: true, name: true, baseUrl: true, isActive: true, lastStatus: true, lastError: true, lastTestedAt: true },
    }).catch(() => []),
    prisma.order.groupBy({ by: ['status'], where: { status: { in: ['PAID', 'PROVISIONING', 'ACTIVE', 'PROVISIONING_FAILED', 'FAILED'] } }, _count: { _all: true } }).catch(() => []),
    prisma.order.findMany({ where: { status: 'PROVISIONING_FAILED' }, orderBy: { updatedAt: 'desc' }, take: 5, select: { id: true, orderNumber: true, provisioningError: true, updatedAt: true } }).catch(() => []),
    prisma.backgroundJob.groupBy({ by: ['status'], _count: { _all: true } }).catch(() => []),
    prisma.backgroundJob.findMany({ where: { status: 'FAILED' }, orderBy: { updatedAt: 'desc' }, take: 5, select: { id: true, type: true, error: true, attempts: true, updatedAt: true } }).catch(() => []),
    prisma.apiLog.groupBy({ by: ['source'], where: { createdAt: { gte: since } }, _count: { _all: true }, _avg: { durationMs: true }, orderBy: { _count: { source: 'desc' } }, take: 12 }).catch(() => []),
    prisma.webhook.groupBy({ by: ['status'], _count: { _all: true } }).catch(() => []),
    prisma.webhook.findMany({ where: { status: { in: ['FAILED', 'INVALID_SIGNATURE'] } }, orderBy: { createdAt: 'desc' }, take: 5, select: { id: true, provider: true, eventType: true, error: true, createdAt: true } }).catch(() => []),
  ]);

  const apiErrors = await prisma.apiLog.count({ where: { createdAt: { gte: since }, ok: false } }).catch(() => 0);
  const apiTotal = apiGroups.reduce((sum, group) => sum + group._count._all, 0);
  const apiGroupsWithAvg = apiGroups
    .map((group) => ({ source: group.source, calls: group._count._all, avgMs: group._avg.durationMs !== null ? Math.round(group._avg.durationMs * 100) / 100 : 0 }))
    .sort((a, b) => b.avgMs - a.avgMs);
  const slowest = apiGroupsWithAvg.length > 0 ? apiGroupsWithAvg[0] : null;

  const provisionMap = Object.fromEntries(provisionCounts.map((row) => [row.status, row._count._all]));
  const activeCount = provisionMap.ACTIVE ?? 0;
  const failedCount = (provisionMap.PROVISIONING_FAILED ?? 0) + (provisionMap.FAILED ?? 0);
  const jobMap = Object.fromEntries(jobCounts.map((row) => [row.status, row._count._all]));
  const webhookMap = Object.fromEntries(webhookCounts.map((row) => [row.status, row._count._all]));
  const deadLetter = await prisma.backgroundJob.count({ where: { deadLetterAt: { not: null } } }).catch(() => 0);

  return {
    checkedAt: new Date().toISOString(),
    database: { ok: databaseOk, latencyMs, error: databaseError },
    redis: { configured: redis.configured, reachable: redis.reachable, circuitOpen: redis.circuitOpen, cache: cacheStats() },
    email: { configured: emailConfigured(), provider: emailProviderName() },
    gateways: {
      famgateway: { enabled: fam.enabled, configured: fam.configured },
      nowpayments: { enabled: nowPayments.enabled, configured: Boolean(nowPayments.configured) },
    },
    providers: providers.map((provider) => ({ ...provider, isActive: provider.isActive, priority: provider.priority })),
    panels,
    provisioning: {
      totalPaidOrders: Object.values(provisionMap).reduce((sum, count) => sum + count, 0),
      active: activeCount,
      failed: failedCount,
      inProgress: (provisionMap.PAID ?? 0) + (provisionMap.PROVISIONING ?? 0),
      successRate: activeCount + failedCount > 0 ? Math.round((activeCount / (activeCount + failedCount)) * 1000) / 10 : null,
      recentFailures: recentFailures.map((row) => ({ id: row.id, orderNumber: row.orderNumber, error: row.provisioningError, updatedAt: row.updatedAt })),
    },
    jobs: {
      pending: jobMap.PENDING ?? 0,
      processing: jobMap.PROCESSING ?? 0,
      done: jobMap.DONE ?? 0,
      failed: jobMap.FAILED ?? 0,
      deadLetter,
      recentFailed: recentFailedJobs,
    },
    api: {
      calls24h: apiTotal,
      errors24h: apiErrors,
      errorRate: apiTotal > 0 ? Math.round((apiErrors / apiTotal) * 10000) / 100 : null,
      avgMs: apiGroupsWithAvg.length > 0 ? Math.round((apiGroupsWithAvg.reduce((sum, group) => sum + group.avgMs * group.calls, 0) / Math.max(1, apiTotal)) * 100) / 100 : null,
      slowestSource: slowest,
    },
    webhooks: {
      received: webhookMap.RECEIVED ?? 0,
      processed: webhookMap.PROCESSED ?? 0,
      failed: webhookMap.FAILED ?? 0,
      invalidSignature: webhookMap.INVALID_SIGNATURE ?? 0,
      ignored: webhookMap.IGNORED ?? 0,
      recentFailed: recentFailedWebhooks,
    },
  };
}
