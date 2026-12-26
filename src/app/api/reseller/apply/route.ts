import { NextRequest } from 'next/server';
import { z } from 'zod';
import { getCurrentUser, verifyCsrf } from '@/lib/auth';
import { audit, fail, getClientIp, ok, rateLimit, tooMany } from '@/lib/http';
import { notifyStaff } from '@/lib/notifications';
import { prisma } from '@/lib/prisma';

export const dynamic = 'force-dynamic';

const schema = z.object({
  companyName: z.string().trim().min(2, 'Company or brand name must be at least 2 characters.').max(100),
  website: z.string().trim().max(200).optional().nullable(),
  notes: z.string().trim().max(1000).optional().nullable(),
});

export async function POST(request: NextRequest) {
  const user = await getCurrentUser();
  if (!user) return fail('Sign in or create an account before applying.', 401);
  if (!verifyCsrf(request)) return fail('Cross-site request blocked.', 403);
  if (!user.emailVerifiedAt) return fail('Verify your email address before applying to be a reseller.', 403);
  const limited = await rateLimit(`reseller-apply:${user.id}`, 4, 60 * 60 * 1000);
  if (!limited.allowed) return tooMany(limited.retryAfter);
  const parsed = schema.safeParse(await request.json().catch(() => null));
  if (!parsed.success) return fail(parsed.error.issues[0]?.message ?? 'Check the application form.', 422);
  if (parsed.data.website && !/^https?:\/\/[^\s]+\.[^\s]+$/i.test(parsed.data.website)) return fail('Website must start with http:// or https:// and include a domain.', 422);
  const existing = await prisma.reseller.findUnique({ where: { userId: user.id } });
  if (existing) return fail(`You already have a reseller application (${existing.status}).`, 409);
  const reseller = await prisma.reseller.create({
    data: { userId: user.id, companyName: parsed.data.companyName, website: parsed.data.website || null, notes: parsed.data.notes || null, status: 'PENDING', wholesaleDiscountPercent: 15 },
  });
  await notifyStaff({ title: 'Reseller application', body: `${user.name} (${user.email}) applied as a reseller for ${reseller.companyName}.`, type: 'INFO', link: '/admin/resellers' });
  await audit({ userId: user.id, action: 'reseller.applied', entity: 'Reseller', entityId: reseller.id, ip: getClientIp(request) });
  return ok({ id: reseller.id, status: reseller.status });
}
