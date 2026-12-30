import 'server-only';
import type { NotificationType, Prisma } from '@prisma/client';
import { prisma } from './prisma';

type Db = Prisma.TransactionClient | typeof prisma;

export interface NotifyInput {
  title: string;
  body: string;
  type?: NotificationType;
  /** Event category, for example ORDER_CREATED or PAYMENT_RECEIVED. */
  kind?: string | null;
  /** Event key, unique per user. Repeated events with the same key do not create duplicates. */
  dedupeKey?: string | null;
  link?: string | null;
}

export async function notify(userId: string, input: NotifyInput, db: Db = prisma) {
  const data = {
    userId,
    title: input.title.slice(0, 160),
    body: input.body.slice(0, 2000),
    type: input.type ?? 'INFO',
    kind: input.kind ?? null,
    dedupeKey: input.dedupeKey ?? null,
    link: input.link ?? null,
  };
  if (input.dedupeKey) {
    const existing = await db.notification.findUnique({ where: { userId_dedupeKey: { userId, dedupeKey: input.dedupeKey } } });
    if (existing) return existing;
  }
  try {
    return await db.notification.create({ data });
  } catch (error) {
    // Unique conflict from a concurrent event with the same dedupe key: return the original row.
    if (input.dedupeKey && error && typeof error === 'object' && 'code' in error && (error as { code?: string }).code === 'P2002') {
      const existing = await db.notification.findUnique({ where: { userId_dedupeKey: { userId, dedupeKey: input.dedupeKey } } });
      if (existing) return existing;
    }
    throw error;
  }
}

export async function notifyStaff(input: NotifyInput, db: Db = prisma) {
  const staff = await db.user.findMany({
    where: { status: 'ACTIVE', role: { isStaff: true } },
    select: { id: true },
  });
  if (staff.length === 0) return 0;
  // One round trip for all staff instead of one read + write per staff member.
  await db.notification.createMany({
    data: staff.map((member) => ({
      userId: member.id,
      title: input.title.slice(0, 160),
      body: input.body.slice(0, 2000),
      type: input.type ?? 'INFO',
      kind: input.kind ?? null,
      dedupeKey: input.dedupeKey ? `${input.dedupeKey}:staff:${member.id}` : null,
      link: input.link ?? null,
    })),
    skipDuplicates: true,
  });
  return staff.length;
}
