import { NextRequest } from 'next/server';
import { z } from 'zod';
import { getCurrentUser, verifyCsrf } from '@/lib/auth';
import { CURRENCY_CODES } from '@/lib/constants';
import { audit, fail, getClientIp, ok } from '@/lib/http';
import { prisma } from '@/lib/prisma';

export const dynamic = 'force-dynamic';

const schema = z.object({
  currency: z.enum(CURRENCY_CODES as [string, ...string[]]).optional(),
  name: z.string().trim().min(2).max(80).optional(),
  phone: z.string().trim().max(30).optional().nullable(),
  country: z.string().trim().max(60).optional().nullable(),
});

export async function PATCH(request: NextRequest) {
  const user = await getCurrentUser();
  if (!user) return fail('Sign in first.', 401);
  if (!verifyCsrf(request)) return fail('Cross-site request blocked.', 403);
  const body = await request.json().catch(() => null);
  const parsed = schema.safeParse(body);
  if (!parsed.success) return fail(parsed.error.issues[0]?.message ?? 'Check the form and try again.', 422);
  const updated = await prisma.user.update({
    where: { id: user.id },
    data: {
      ...(parsed.data.currency ? { currency: parsed.data.currency as 'USD' } : {}),
      ...(parsed.data.name ? { name: parsed.data.name } : {}),
      ...(parsed.data.phone !== undefined ? { phone: parsed.data.phone || null } : {}),
      ...(parsed.data.country !== undefined ? { country: parsed.data.country || null } : {}),
    },
    select: { id: true, name: true, email: true, currency: true, phone: true, country: true },
  });
  if (parsed.data.currency) {
    await audit({ userId: user.id, action: 'account.currency_changed', entity: 'User', entityId: user.id, metadata: { currency: parsed.data.currency }, ip: getClientIp(request) });
  }
  return ok({ user: updated });
}
