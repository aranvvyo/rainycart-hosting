import { redirect } from 'next/navigation';
import { AdminShell } from '@/components/admin-shell';
import { adminPermissions, requireAdminPage } from '@/lib/admin';
import { prisma } from '@/lib/prisma';

export const dynamic = 'force-dynamic';

export default async function AdminLayout({ children }: { children: React.ReactNode }) {
  const viewer = await requireAdminPage();
  if (!viewer) redirect('/admin/login?next=/admin');
  const unread = await prisma.notification.count({ where: { userId: viewer.id, readAt: null } });
  return (
    <AdminShell
      user={{
        name: viewer.name,
        email: viewer.email,
        roleLabel: viewer.role.name,
        accountLinks: [
          { href: '/admin/security', label: 'Password & security' },
          { href: '/dashboard', label: 'Customer dashboard' },
          { href: '/admin/settings', label: 'Store settings' },
          { href: '/admin/activity', label: 'Activity log' },
        ],
      }}
      unreadCount={unread}
      permissions={adminPermissions(viewer)}
    >
      {children}
    </AdminShell>
  );
}
