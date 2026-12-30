import { NextRequest } from 'next/server';
import { fail, ok } from '@/lib/http';
import { processRenewalCycle } from '@/lib/renewals-cron';
import { logError } from '@/lib/logger';

export const dynamic = 'force-dynamic';

function authorized(request: NextRequest): boolean {
  const secret = process.env.CRON_SECRET;
  if (!secret) return false;
  const header = request.headers.get('authorization') || '';
  return header === `Bearer ${secret}`;
}

export async function GET(request: NextRequest) {
  if (!process.env.CRON_SECRET) return fail('CRON_SECRET is not configured on the server.', 503);
  if (!authorized(request)) return fail('Unauthorized cron request.', 401);
  try {
    const result = await processRenewalCycle();
    return ok(result);
  } catch (error) {
    logError("cron.renewals", error);
    return fail('Renewal cycle failed.', 500);
  }
}

export const POST = GET;
