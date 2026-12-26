import { NextRequest } from 'next/server';
import crypto from 'node:crypto';
import { getCurrentUser, verifyCsrf } from '@/lib/auth';
import { audit, fail, getClientIp, ok, rateLimit, tooMany } from '@/lib/http';
import { notifyStaff } from '@/lib/notifications';
import { prisma } from '@/lib/prisma';

export const dynamic = 'force-dynamic';

const ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';

function makeCode(name: string): string {
  const base = name.replace(/[^a-zA-Z0-9]/g, '').toUpperCase().slice(0, 6) || 'SWAP';
  const bytes = crypto.randomBytes(4);
  let suffix = '';
  for (let i = 0; i < 4; i += 1) suffix += ALPHABET[bytes[i] % ALPHABET.length];
  return `${base}${suffix}`;
}

export async function POST(request: NextRequest) {
  const user = await getCurrentUser();
  if (!user) return fail('Sign in to apply.', 401);
  if (!verifyCsrf(request)) return fail('Cross-site request blocked.', 403);
  if (!user.emailVerifiedAt) return fail('Verify your email address before applying to the affiliate program.', 403);
  const limited = await rateLimit(`affiliate-apply:${user.id}`, 4, 60 * 60 * 1000);
  if (!limited.allowed) return tooMany(limited.retryAfter);
  const existing = await prisma.affiliate.findUnique({ where: { userId: user.id } });
  if (existing) return fail('You already have an affiliate account.', 409);
  let referralCode = makeCode(user.name);
  for (let attempt = 0; attempt < 6; attempt += 1) {
    const clash = await prisma.affiliate.findUnique({ where: { referralCode } });
    if (!clash) break;
    referralCode = makeCode(user.name);
  }
  const affiliate = await prisma.affiliate.create({
    data: { userId: user.id, referralCode, status: 'PENDING', commissionPercent: 10 },
  });
  await notifyStaff({
    title: 'Affiliate application',
    body: `${user.name} (${user.email}) applied to the affiliate program. Code ${affiliate.referralCode}.`,
    type: 'INFO',
    link: '/admin/affiliates',
  });
  await audit({ userId: user.id, action: 'affiliate.applied', entity: 'Affiliate', entityId: affiliate.id, ip: getClientIp(request) });
  return ok({ referralCode: affiliate.referralCode, status: affiliate.status });
}
