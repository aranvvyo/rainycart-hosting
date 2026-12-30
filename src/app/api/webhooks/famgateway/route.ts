import { NextRequest, after } from 'next/server';
import { handleFamGatewayWebhook } from '@/lib/payments/famgateway-webhook';
import { runJobs } from '@/lib/jobs';
import { logError } from '@/lib/logger';

export const dynamic = 'force-dynamic';

export async function POST(request: NextRequest) {
  const rawBody = await request.text();
  const signature = request.headers.get('x-famgateway-signature');
  if (rawBody.length > 100_000) return Response.json({ ok: false, error: 'Payload too large' }, { status: 413 });
  const result = await handleFamGatewayWebhook(rawBody, signature);
  if (result.status === 200) {
    after(async () => {
      try {
        await runJobs({ limit: 3 });
      } catch (error) {
        logError("webhook.famgateway.background.jobs.failed", error);
      }
    });
  }
  return Response.json(result.body, { status: result.status });
}
