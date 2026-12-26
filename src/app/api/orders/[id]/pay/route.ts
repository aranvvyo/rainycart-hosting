import { NextRequest, after } from 'next/server';
import { z } from 'zod';
import { getCurrentUser, verifyCsrf } from '@/lib/auth';
import { fail, getClientIp, ok, rateLimit, tooMany } from '@/lib/http';
import { SUPPORTED_GATEWAYS } from '@/lib/constants';
import { OrderPaymentError } from '@/lib/orders';
import { PaymentError, startPayment } from '@/lib/payments/service';
import { runJobs } from '@/lib/jobs';

export const dynamic = 'force-dynamic';

const schema = z.object({ gateway: z.enum(SUPPORTED_GATEWAYS) });

export async function POST(request: NextRequest, context: { params: Promise<{ id: string }> }) {
  const user = await getCurrentUser();
  if (!user) return fail('Sign in to continue.', 401);
  if (!verifyCsrf(request)) return fail('Cross-site request blocked.', 403);
  const { id } = await context.params;
  const limited = await rateLimit(`pay:${user.id}:${id}`, 20, 60 * 1000);
  if (!limited.allowed) return tooMany(limited.retryAfter);
  const body = await request.json().catch(() => null);
  const parsed = schema.safeParse(body);
  if (!parsed.success) return fail('Choose a supported payment method.', 422);

  try {
    const instructions = await startPayment(user, id, parsed.data.gateway);
    if (parsed.data.gateway === 'wallet' && !instructions.alreadyPaid) {
      // Provision after the response is sent; the DB-backed job queue makes this safe on serverless too.
      after(async () => {
        try {
          await runJobs({ limit: 2 });
        } catch (error) {
          console.error('[orders:pay] background jobs failed', error);
        }
      });
    }
    return ok(instructions);
  } catch (error) {
    if (error instanceof OrderPaymentError) return fail(error.message, error.status);
    if (error instanceof PaymentError) return fail(error.message, error.status);
    console.error('[orders:pay]', error);
    return fail('Could not start the payment. Please try again.', 500);
  }
}
