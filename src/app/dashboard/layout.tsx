import { redirect } from 'next/navigation';
import { DashboardShell } from '@/components/dashboard-shell';
import { getViewer, isStaff, roleKey } from '@/lib/auth';
import { prisma } from '@/lib/prisma';

export const dynamic = 'force-dynamic';

export default async function DashboardLayout({ children }: { children: React.ReactNode }) {
  const viewer = await getViewer();
  if (!viewer) redirect('/login?next=/dashboard');
  const [unread, reseller] = await Promise.all([
    prisma.notification.count({ where: { userId: viewer.id, readAt: null } }),
    prisma.reseller.findUnique({ where: { userId: viewer.id }, select: { status: true } }),
  ]);
  const role = roleKey(viewer);
  return (
    <DashboardShell
      user={{
        name: viewer.displayName || viewer.name,
        email: viewer.email,
        roleLabel: viewer.role.name,
        avatarUrl: viewer.avatarUpdatedAt ? `/api/account/avatar/${viewer.id}?v=${viewer.avatarUpdatedAt.getTime()}` : null,
        accountLinks: [
          { href: '/dashboard/profile', label: 'Profile' },
          { href: '/dashboard/account', label: 'Account' },
          { href: '/dashboard/security', label: 'Security' },
          { href: '/dashboard/settings', label: 'Settings' },
        ],
      }}
      unreadCount={unread}
      isReseller={reseller?.status === 'ACTIVE' || role === 'RESELLER'}
      isStaff={isStaff(viewer)}
    >
      {children}
    </DashboardShell>
  );
}
