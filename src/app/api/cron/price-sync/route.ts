import { NextRequest } from 'next/server';
import { fail, ok } from '@/lib/http';
import { runPriceSync } from '@/lib/price-sync';
import { logError } from '@/lib/logger';

export const dynamic = 'force-dynamic';

function authorized(request: NextRequest): boolean {
  const secret = process.env.CRON_SECRET;
  if (!secret) return false;
  const bearer = request.headers.get('authorization') || '';
  const header = request.headers.get('x-cron-secret') || '';
  return bearer === `Bearer ${secret}` || header === secret;
}

/** 24-hour supplier price sync. Protected with CRON_SECRET. With no source configured, no prices change. */
export async function GET(request: NextRequest) {
  if (!process.env.CRON_SECRET) return fail('CRON_SECRET is not configured on the server.', 503);
  if (!authorized(request)) return fail('Unauthorized cron request.', 401);
  try {
    const result = await runPriceSync();
    return ok(result);
  } catch (error) {
    logError("cron.price.sync", error);
    return fail('Price sync failed.', 500);
  }
}

export const POST = GET;
