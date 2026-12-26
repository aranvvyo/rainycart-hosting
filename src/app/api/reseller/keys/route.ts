import { NextRequest } from 'next/server';
import { z } from 'zod';
import { getCurrentUser, verifyCsrf } from '@/lib/auth';
import { audit, fail, getClientIp, ok, rateLimit, tooMany } from '@/lib/http';
import { prisma } from '@/lib/prisma';
import { generateResellerKey } from '@/lib/reseller';

export const dynamic = 'force-dynamic';

const createSchema = z.object({ label: z.string().trim().min(2, 'Label must be at least 2 characters.').max(60), scopes: z.array(z.enum(['read', 'orders', 'services'])).min(1).max(3).optional() });
const revokeSchema = z.object({ id: z.string().min(3).max(80) });

export async function POST(request: NextRequest) {
  const user = await getCurrentUser();
  if (!user) return fail('Sign in first.', 401);
  if (!verifyCsrf(request)) return fail('Cross-site request blocked.', 403);
  const limited = await rateLimit(`reseller-key:${user.id}`, 10, 10 * 60 * 1000);
  if (!limited.allowed) return tooMany(limited.retryAfter);
  const reseller = await prisma.reseller.findUnique({ where: { userId: user.id }, include: { _count: { select: { apiKeys: { where: { isActive: true } } } } } });
  if (!reseller) return fail('You do not have a reseller account.', 403);
  if (reseller.status !== 'ACTIVE') return fail('Your reseller account must be approved before you can create API keys.', 403);
  if (reseller._count.apiKeys >= 10) return fail('You already have 10 active API keys. Revoke one before creating another.', 409);
  const parsed = createSchema.safeParse(await request.json().catch(() => null));
  if (!parsed.success) return fail(parsed.error.issues[0]?.message ?? 'Enter a label for the key.', 422);
  const generated = generateResellerKey();
  const scopes = parsed.data.scopes && parsed.data.scopes.length > 0 ? parsed.data.scopes : ['read', 'orders', 'services'];
  const record = await prisma.resellerApiKey.create({ data: { resellerId: reseller.id, label: parsed.data.label, keyPrefix: generated.prefix, keyHash: generated.hash, scopes } });
  await audit({ userId: user.id, action: 'reseller.api_key_created', entity: 'ResellerApiKey', entityId: record.id, metadata: { label: record.label, prefix: record.keyPrefix }, ip: getClientIp(request) });
  return ok({ key: generated.plain, record: { id: record.id, label: record.label, keyPrefix: record.keyPrefix, scopes: record.scopes, createdAt: record.createdAt } });
}

export async function DELETE(request: NextRequest) {
  const user = await getCurrentUser();
  if (!user) return fail('Sign in first.', 401);
  if (!verifyCsrf(request)) return fail('Cross-site request blocked.', 403);
  const parsed = revokeSchema.safeParse(await request.json().catch(() => null));
  if (!parsed.success) return fail('Key identifier is missing.', 422);
  const reseller = await prisma.reseller.findUnique({ where: { userId: user.id } });
  if (!reseller) return fail('You do not have a reseller account.', 403);
  const key = await prisma.resellerApiKey.findFirst({ where: { id: parsed.data.id, resellerId: reseller.id } });
  if (!key) return fail('API key not found.', 404);
  if (!key.isActive) return ok({ revoked: true });
  await prisma.resellerApiKey.update({ where: { id: key.id }, data: { isActive: false, revokedAt: new Date() } });
  await audit({ userId: user.id, action: 'reseller.api_key_revoked', entity: 'ResellerApiKey', entityId: key.id, ip: getClientIp(request) });
  return ok({ revoked: true });
}
