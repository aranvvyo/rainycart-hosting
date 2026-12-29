import { redirect } from 'next/navigation';
import type { Metadata } from 'next';
import { NotificationsClient, type NotificationRow } from '@/components/notifications-client';
import { Pagination } from '@/components/pagination';
import { PageHeader } from '@/components/ui';
import { getViewer } from '@/lib/auth';
import { prisma } from '@/lib/prisma';

export const dynamic = 'force-dynamic';
export const metadata: Metadata = { title: 'Notifications' };

const PAGE_SIZE = 20;

export default async function NotificationsPage({ searchParams }: { searchParams: Promise<{ page?: string }> }) {
  const viewer = await getViewer();
  if (!viewer) redirect('/login?next=/dashboard/notifications');
  const params = await searchParams;
  const page = Math.max(1, Number(params.page ?? 1) || 1);
  const [notifications, total] = await Promise.all([
    prisma.notification.findMany({ where: { userId: viewer.id }, orderBy: { createdAt: 'desc' }, take: PAGE_SIZE, skip: (page - 1) * PAGE_SIZE }),
    prisma.notification.count({ where: { userId: viewer.id } }),
  ]);
  const items: NotificationRow[] = notifications.map((item) => ({
    id: item.id,
    title: item.title,
    body: item.body,
    type: item.type,
    kind: item.kind,
    link: item.link,
    readAt: item.readAt?.toISOString() ?? null,
    createdAt: item.createdAt.toISOString(),
  }));
  const pages = Math.max(1, Math.ceil(total / PAGE_SIZE));
  return (
    <div>
      <PageHeader title="Notifications" description="Order updates, verified payments, provisioning results, renewals and support replies for your account." />
      <NotificationsClient items={items} />
      <Pagination page={page} pages={pages} basePath="/dashboard/notifications" />
    </div>
  );
}
