import { redirect } from 'next/navigation';
import type { Metadata } from 'next';
import { NotificationsClient, type NotificationRow } from '@/components/notifications-client';
import { PageHeader } from '@/components/ui';
import { getViewer } from '@/lib/auth';
import { prisma } from '@/lib/prisma';

export const dynamic = 'force-dynamic';
export const metadata: Metadata = { title: 'Notifications' };

export default async function NotificationsPage() {
  const viewer = await getViewer();
  if (!viewer) redirect('/login?next=/dashboard/notifications');
  const notifications = await prisma.notification.findMany({ where: { userId: viewer.id }, orderBy: { createdAt: 'desc' }, take: 100 });
  const items: NotificationRow[] = notifications.map((item) => ({ id: item.id, title: item.title, body: item.body, type: item.type, link: item.link, readAt: item.readAt?.toISOString() ?? null, createdAt: item.createdAt.toISOString() }));
  return (
    <div>
      <PageHeader title="Notifications" description="Order updates, verified payments, provisioning results, renewals and support replies for your account." />
      <NotificationsClient items={items} />
    </div>
  );
}
