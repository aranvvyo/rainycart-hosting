import { NextResponse } from 'next/server';
import { prisma } from '@/lib/prisma';
import { redisHealth } from '@/lib/redis';
import { breakerSnapshot } from '@/lib/resilience';
import { emailConfigured, emailSenderSummary } from '@/lib/email';

export const dynamic = 'force-dynamic';

export async function GET() {
  const started = Date.now();
  let databaseReachable = false;
  let databaseLatencyMs: number | null = null;
  try {
    const dbStarted = Date.now();
    await prisma.$queryRaw`SELECT 1`;
    databaseLatencyMs = Date.now() - dbStarted;
    databaseReachable = true;
  } catch {
    databaseReachable = false;
  }
  const redis = await redisHealth().catch(() => ({ configured: false, reachable: false, circuitOpen: false }));
  const breakers = breakerSnapshot();
  const openBreakers = Object.entries(breakers)
    .filter(([, value]) => value.open)
    .map(([name]) => name);
  const emailReady = emailConfigured();
  const emailStatus = emailSenderSummary();
  const status = databaseReachable ? (openBreakers.length > 0 ? 'degraded' : 'healthy') : 'unhealthy';

  return NextResponse.json(
    {
      ok: databaseReachable,
      status,
      database: databaseReachable ? 'reachable' : 'unreachable',
      databaseLatencyMs,
      redis,
      openCircuits: openBreakers,
      email: {
        provider: emailStatus.provider,
        configured: emailReady,
        senderDomain: emailStatus.senderDomain,
        sandboxSender: emailStatus.sandboxSender,
        reason: emailStatus.reason,
      },
      durationMs: Date.now() - started,
      time: new Date().toISOString(),
    },
    { status: databaseReachable ? 200 : 503, headers: { 'Cache-Control': 'no-store' } }
  );
}
