import { redirect } from 'next/navigation';
import type { ReactNode } from 'react';
import { ResellerShell } from '@/components/reseller-shell';
import { getViewer } from '@/lib/auth';
import { prisma } from '@/lib/prisma';

export const dynamic = 'force-dynamic';

export default async function ResellerDashboardLayout({ children }: { children: ReactNode }) {
  const viewer = await getViewer();
  if (!viewer) redirect('/login?next=/partners/dashboard');
  const partner = await prisma.reseller.findUnique({ where: { userId: viewer.id } });
  if (!partner || partner.status !== 'ACTIVE') redirect('/partners');
  const unread = await prisma.notification.count({ where: { userId: viewer.id, readAt: null } });
  return (
    <ResellerShell
      unreadCount={unread}
      user={{
        name: viewer.name,
        email: viewer.email,
        roleLabel: `Partner · ${partner.companyName || 'Partner'}`,
        accountLinks: [
          { href: '/partners/dashboard', label: 'Partner dashboard' },
          { href: '/partners/docs', label: 'API documentation' },
          { href: '/dashboard/settings', label: 'Account settings' },
        ],
      }}
    >
      {children}
    </ResellerShell>
  );
}
