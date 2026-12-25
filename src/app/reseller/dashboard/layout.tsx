import { redirect } from 'next/navigation';
import type { ReactNode } from 'react';
import { ResellerShell } from '@/components/reseller-shell';
import { getViewer } from '@/lib/auth';
import { prisma } from '@/lib/prisma';

export const dynamic = 'force-dynamic';

export default async function ResellerDashboardLayout({ children }: { children: ReactNode }) {
  const viewer = await getViewer();
  if (!viewer) redirect('/login?next=/reseller/dashboard');
  const reseller = await prisma.reseller.findUnique({ where: { userId: viewer.id } });
  if (!reseller || reseller.status !== 'ACTIVE') redirect('/reseller');
  const unread = await prisma.notification.count({ where: { userId: viewer.id, readAt: null } });
  return (
    <ResellerShell
      unreadCount={unread}
      user={{
        name: viewer.name,
        email: viewer.email,
        roleLabel: `Reseller · ${reseller.companyName || 'Partner'}`,
        accountLinks: [
          { href: '/reseller/dashboard', label: 'Reseller dashboard' },
          { href: '/reseller/docs', label: 'API documentation' },
          { href: '/dashboard/settings', label: 'Account settings' },
        ],
      }}
    >
      {children}
    </ResellerShell>
  );
}
