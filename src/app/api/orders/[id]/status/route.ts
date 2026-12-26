import { NextRequest, after } from 'next/server';
import { getCurrentUser } from '@/lib/auth';
import { fail, ok, rateLimit, tooMany } from '@/lib/http';
import { prisma } from '@/lib/prisma';
import { reconcileFamPayments } from '@/lib/payments/service';
import { runJobs } from '@/lib/jobs';

export const dynamic = 'force-dynamic';

export async function GET(request: NextRequest, context: { params: Promise<{ id: string }> }) {
  const user = await getCurrentUser();
  if (!user) return fail('Sign in to continue.', 401);
  const { id } = await context.params;
  const limited = await rateLimit(`order-status:${user.id}:${id}`, 30, 60 * 1000);
  if (!limited.allowed) return tooMany(limited.retryAfter);

  const order = await prisma.order.findUnique({ where: { id }, select: { id: true, userId: true, status: true } });
  if (!order || order.userId !== user.id) return fail('Order not found.', 404);

  let currentStatus = order.status;
  if (currentStatus === 'PENDING_PAYMENT' || currentStatus === 'FAILED') {
    // Only the FamGateway flow can be reconciled by polling; crypto settles through signed webhooks only.
    const result = await reconcileFamPayments(order.id);
    if (result.orderStatus) currentStatus = result.orderStatus as typeof currentStatus;
    if (result.settled) {
      after(async () => {
        try {
          await runJobs({ limit: 2 });
        } catch (error) {
          console.error('[orders:status] background jobs failed', error);
        }
      });
    }
  } else if (currentStatus === 'PAID') {
    // Nudge the queue if a worker has not picked up the provisioning job yet.
    after(async () => {
      try {
        await runJobs({ limit: 2 });
      } catch (error) {
        console.error('[orders:status] background jobs failed', error);
      }
    });
  }

  const fresh = await prisma.order.findUnique({
    where: { id: order.id },
    include: { payments: { orderBy: { createdAt: 'desc' } } },
  });
  if (!fresh) return fail('Order not found.', 404);
  const latestPayment = fresh.payments[0] ?? null;
  return ok({
    orderId: fresh.id,
    orderNumber: fresh.orderNumber,
    orderStatus: fresh.status,
    paymentStatus: latestPayment?.status ?? null,
    paymentId: latestPayment?.id ?? null,
    provisioningError: fresh.provisioningError,
  });
}
