import { NextRequest, after } from 'next/server';
import { handleNowPaymentsWebhook } from '@/lib/payments/nowpayments-webhook';
import { runJobs } from '@/lib/jobs';
import { logError } from '@/lib/logger';

export const dynamic = 'force-dynamic';

export async function POST(request: NextRequest) {
  const rawBody = await request.text();
  const signature = request.headers.get('x-nowpayments-sig');
  if (rawBody.length > 100_000) return Response.json({ ok: false, error: 'Payload too large' }, { status: 413 });
  const result = await handleNowPaymentsWebhook(rawBody, signature);
  if (result.status === 200) {
    after(async () => {
      try {
        await runJobs({ limit: 3 });
      } catch (error) {
        logError("webhook.nowpayments.background.jobs.failed", error);
      }
    });
  }
  return Response.json(result.body, { status: result.status });
}
