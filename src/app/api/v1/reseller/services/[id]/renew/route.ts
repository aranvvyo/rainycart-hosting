import { NextRequest } from 'next/server';
import { z } from 'zod';
import { fail, ok } from '@/lib/http';
import { authenticateResellerRequest, logResellerRequest, renewResellerService, ResellerOrderError } from '@/lib/reseller';
import { logError } from '@/lib/logger';

export const dynamic = 'force-dynamic';

const schema = z.object({ idempotencyKey: z.string().trim().min(4).max(80).optional().nullable() });

export async function POST(request: NextRequest, context: { params: Promise<{ id: string }> }) {
  const started = Date.now();
  const auth = await authenticateResellerRequest(request, 'services');
  if ('response' in auth) return auth.response;
  const { reseller, apiKey } = auth.context;
  const meta = { apiKeyId: apiKey.id, resellerId: reseller.id };
  const { id } = await context.params;
  const parsed = schema.safeParse(await request.json().catch(() => ({})));
  if (!parsed.success) {
    await logResellerRequest(request, 422, false, reseller.id, 'Invalid renewal request.', started, meta);
    return fail('Invalid renewal request.', 422);
  }
  try {
    const result = await renewResellerService({ reseller, serviceId: id, idempotencyKey: parsed.data.idempotencyKey });
    await logResellerRequest(request, result.alreadyProcessed ? 200 : 201, true, id, null, started, meta);
    return ok(result, result.alreadyProcessed ? 200 : 201);
  } catch (error) {
    if (error instanceof ResellerOrderError) {
      await logResellerRequest(request, error.status, false, reseller.id, error.message, started, meta);
      return fail(error.message, error.status);
    }
    logError("reseller.renew", error);
    await logResellerRequest(request, 500, false, reseller.id, 'Renewal failed.', started, meta);
    return fail('Could not renew the service.', 500);
  }
}
