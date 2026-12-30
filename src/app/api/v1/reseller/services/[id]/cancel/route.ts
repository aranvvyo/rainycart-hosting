import { NextRequest } from 'next/server';
import { z } from 'zod';
import { fail, ok } from '@/lib/http';
import { authenticateResellerRequest, cancelResellerService, logResellerRequest, ResellerOrderError } from '@/lib/reseller';
import { logError } from '@/lib/logger';

export const dynamic = 'force-dynamic';

const schema = z.object({ reason: z.string().trim().max(300).optional().nullable() });

export async function POST(request: NextRequest, context: { params: Promise<{ id: string }> }) {
  const started = Date.now();
  const auth = await authenticateResellerRequest(request, 'services');
  if ('response' in auth) return auth.response;
  const { reseller, apiKey } = auth.context;
  const meta = { apiKeyId: apiKey.id, resellerId: reseller.id };
  const { id } = await context.params;
  const parsed = schema.safeParse(await request.json().catch(() => ({})));
  if (!parsed.success) {
    await logResellerRequest(request, 422, false, reseller.id, 'Invalid cancellation request.', started, meta);
    return fail('Invalid cancellation request.', 422);
  }
  try {
    const result = await cancelResellerService({ reseller, serviceId: id, reason: parsed.data.reason });
    await logResellerRequest(request, 200, true, id, null, started, meta);
    return ok(result);
  } catch (error) {
    if (error instanceof ResellerOrderError) {
      await logResellerRequest(request, error.status, false, reseller.id, error.message, started, meta);
      return fail(error.message, error.status);
    }
    logError("reseller.cancel", error);
    await logResellerRequest(request, 500, false, reseller.id, 'Cancellation failed.', started, meta);
    return fail('Could not request cancellation.', 500);
  }
}
