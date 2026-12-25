import 'server-only';
import type { NotificationType, Prisma } from '@prisma/client';
import { prisma } from './prisma';

type Db = Prisma.TransactionClient | typeof prisma;

export async function notify(
  userId: string,
  input: { title: string; body: string; type?: NotificationType; link?: string | null },
  db: Db = prisma
) {
  return db.notification.create({
    data: {
      userId,
      title: input.title,
      body: input.body,
      type: input.type ?? 'INFO',
      link: input.link ?? null,
    },
  });
}

export async function notifyStaff(
  input: { title: string; body: string; type?: NotificationType; link?: string | null },
  db: Db = prisma
) {
  const staff = await db.user.findMany({
    where: { status: 'ACTIVE', role: { isStaff: true } },
    select: { id: true },
  });
  for (const member of staff) {
    await notify(member.id, input, db);
  }
  return staff.length;
}
