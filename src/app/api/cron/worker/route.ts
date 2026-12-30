import { NextRequest } from 'next/server';
import { fail, ok } from '@/lib/http';
import { ensurePeriodicJobs, runJobs } from '@/lib/jobs';
import { logError } from '@/lib/logger';

export const dynamic = 'force-dynamic';

function authorized(request: NextRequest): boolean {
  const secret = process.env.CRON_SECRET;
  if (!secret) return false;
  return (request.headers.get('authorization') || '') === `Bearer ${secret}`;
}

export async function GET(request: NextRequest) {
  if (!process.env.CRON_SECRET) return fail('CRON_SECRET is not configured on the server.', 503);
  if (!authorized(request)) return fail('Unauthorized cron request.', 401);
  try {
    const periodic = await ensurePeriodicJobs();
    const result = await runJobs({ limit: 10 });
    return ok({ periodic, ...result });
  } catch (error) {
    logError("cron.worker", error);
    return fail('Worker run failed.', 500);
  }
}

export const POST = GET;
