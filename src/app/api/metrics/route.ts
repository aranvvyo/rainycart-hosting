import { NextResponse } from 'next/server';
import { prisma } from '@/lib/prisma';
import { can, getCurrentUser } from '@/lib/auth';
import { cacheStats, redisHealth } from '@/lib/redis';
import { breakerSnapshot } from '@/lib/resilience';
import { metricsSnapshot } from '@/lib/metrics';
import { emailConfigured, emailProviderName } from '@/lib/email';
import { pendingEmailCount } from '@/lib/email-queue';

export const dynamic = 'force-dynamic';

async function authorized(request: Request): Promise<boolean> {
  const secret = process.env.CRON_SECRET;
  if (secret) {
    const auth = request.headers.get('authorization') ?? '';
    if (auth === `Bearer ${secret}`) return true;
  }
  try {
    const user = await getCurrentUser();
    return Boolean(user && can(user, 'settings.manage'));
  } catch {
    return false;
  }
}

export async function GET(request: Request) {
  if (!(await authorized(request))) {
    return NextResponse.json({ ok: false, error: 'Unauthorized' }, { status: 401, headers: { 'Cache-Control': 'no-store' } });
  }

  const now = new Date();
  const since24h = new Date(now.getTime() - 24 * 60 * 60 * 1000);
  const dbStarted = Date.now();
  let databaseLatencyMs: number | null = null;
  let jobCounts: Record<string, number> = {};
  let apiLogSummary: { count: number; avgMs: number | null; p95Ms: number | null; errors: number } = { count: 0, avgMs: null, p95Ms: null, errors: 0 };
  let failedJobs = 0;
  try {
    await prisma.$queryRaw`SELECT 1`;
    databaseLatencyMs = Date.now() - dbStarted;
    const grouped = await prisma.backgroundJob.groupBy({ by: ['status'], _count: { _all: true } });
    jobCounts = Object.fromEntries(grouped.map((row) => [row.status, row._count._all]));
    failedJobs = jobCounts.FAILED ?? 0;
    const logs = await prisma.apiLog.findMany({
      where: { createdAt: { gte: since24h }, durationMs: { not: null } },
      select: { durationMs: true, ok: true },
      orderBy: { createdAt: 'desc' },
      take: 5000,
    });
    const durations = logs.map((row) => row.durationMs ?? 0).sort((a, b) => a - b);
    apiLogSummary = {
      count: logs.length,
      avgMs: durations.length ? Math.round((durations.reduce((sum, value) => sum + value, 0) / durations.length) * 100) / 100 : null,
      p95Ms: durations.length ? durations[Math.min(durations.length - 1, Math.ceil(durations.length * 0.95) - 1)] : null,
      errors: logs.filter((row) => !row.ok).length,
    };
  } catch {
    databaseLatencyMs = null;
  }

  return NextResponse.json(
    {
      ok: true,
      generatedAt: now.toISOString(),
      process: {
        uptimeSeconds: Math.round(process.uptime()),
        node: process.version,
        rssMb: Math.round((process.memoryUsage().rss / 1024 / 1024) * 10) / 10,
      },
      http: metricsSnapshot(),
      apiLogs24h: apiLogSummary,
      database: { reachable: databaseLatencyMs !== null, latencyMs: databaseLatencyMs },
      cache: { ...cacheStats(), redis: await redisHealth().catch(() => ({ configured: false, reachable: false, circuitOpen: true })) },
      circuits: breakerSnapshot(),
      jobs: { counts: jobCounts, failed: failedJobs, pendingEmail: await pendingEmailCount().catch(() => null) },
      email: { provider: emailProviderName(), configured: emailConfigured(), from: process.env.EMAIL_FROM ?? null, appUrlConfigured: Boolean(process.env.APP_URL) },
    },
    { headers: { 'Cache-Control': 'no-store' } }
  );
}
