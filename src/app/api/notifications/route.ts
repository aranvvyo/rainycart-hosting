import { NextRequest } from 'next/server';
import { z } from 'zod';
import { getCurrentUser, verifyCsrf } from '@/lib/auth';
import { audit, fail, ok, rateLimit, tooMany } from '@/lib/http';
import { prisma } from '@/lib/prisma';

export const dynamic = 'force-dynamic';

const schema = z.object({ id: z.string().min(1).max(80).optional(), all: z.boolean().optional() });

export async function GET(request: NextRequest) {
  const user = await getCurrentUser();
  if (!user) return fail('Sign in first.', 401);
  const limited = await rateLimit(`notifications:get:${user.id}`, 120, 60 * 1000);
  if (!limited.allowed) return tooMany(limited.retryAfter);
  const url = new URL(request.url);
  const page = Math.max(1, Number(url.searchParams.get('page') ?? 1) || 1);
  const limit = Math.min(50, Math.max(1, Number(url.searchParams.get('limit') ?? 20) || 20));
  const unreadOnly = url.searchParams.get('unread') === '1';
  const where = { userId: user.id, ...(unreadOnly ? { readAt: null } : {}) };
  const [items, total, unread] = await Promise.all([
    prisma.notification.findMany({ where, orderBy: { createdAt: 'desc' }, skip: (page - 1) * limit, take: limit }),
    prisma.notification.count({ where }),
    prisma.notification.count({ where: { userId: user.id, readAt: null } }),
  ]);
  return ok({
    items: items.map((item) => ({
      id: item.id,
      title: item.title,
      body: item.body,
      type: item.type,
      kind: item.kind,
      link: item.link,
      readAt: item.readAt?.toISOString() ?? null,
      createdAt: item.createdAt.toISOString(),
    })),
    unread,
    page,
    limit,
    total,
    pages: Math.max(1, Math.ceil(total / limit)),
  });
}

export async function POST(request: NextRequest) {
  const user = await getCurrentUser();
  if (!user) return fail('Sign in first.', 401);
  if (!verifyCsrf(request)) return fail('Cross-site request blocked.', 403);
  const limited = await rateLimit(`notifications:write:${user.id}`, 60, 60 * 1000);
  if (!limited.allowed) return tooMany(limited.retryAfter);
  const parsed = schema.safeParse(await request.json().catch(() => ({})));
  if (!parsed.success) return fail('Invalid request.', 422);
  if (parsed.data.all) {
    const result = await prisma.notification.updateMany({ where: { userId: user.id, readAt: null }, data: { readAt: new Date() } });
    await audit({ userId: user.id, action: 'notifications.marked_all_read', entity: 'Notification', metadata: { updated: result.count } });
    return ok({ updated: result.count });
  }
  if (!parsed.data.id) return fail('Notification identifier is missing.', 422);
  // Ownership is part of the update filter: a customer can never mark another customer's notification.
  const result = await prisma.notification.updateMany({ where: { id: parsed.data.id, userId: user.id, readAt: null }, data: { readAt: new Date() } });
  if (result.count > 0) await audit({ userId: user.id, action: 'notifications.marked_read', entity: 'Notification', entityId: parsed.data.id, metadata: { updated: result.count } });
  return ok({ updated: result.count });
}

export async function DELETE(request: NextRequest) {
  const user = await getCurrentUser();
  if (!user) return fail('Sign in first.', 401);
  if (!verifyCsrf(request)) return fail('Cross-site request blocked.', 403);
  const result = await prisma.notification.deleteMany({ where: { userId: user.id, readAt: { not: null } } });
  await audit({ userId: user.id, action: 'notifications.cleared_read', entity: 'Notification', metadata: { cleared: result.count } });
  return ok({ cleared: true });
}
