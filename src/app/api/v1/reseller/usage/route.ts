import { NextRequest } from 'next/server';
import { ok } from '@/lib/http';
import { authenticateResellerRequest, getResellerSummary, logResellerRequest } from '@/lib/reseller';

export const dynamic = 'force-dynamic';

export async function GET(request: NextRequest) {
  const started = Date.now();
  const auth = await authenticateResellerRequest(request, 'read');
  if ('response' in auth) return auth.response;
  const { reseller, apiKey } = auth.context;
  const summary = await getResellerSummary(reseller.id);
  await logResellerRequest(request, 200, true, reseller.id, null, started, { apiKeyId: apiKey.id, resellerId: reseller.id });
  return ok(summary);
}
