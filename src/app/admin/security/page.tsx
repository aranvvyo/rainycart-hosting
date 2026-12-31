import { cookies } from 'next/headers';
import type { Metadata } from 'next';
import { PasswordForm, SessionsManager, TwoFactorPanel, type SessionRow } from '@/components/account-client';
import { PageHeader } from '@/components/ui';
import { requireAdminPage } from '@/lib/admin';
import { SESSION_COOKIE } from '@/lib/auth';
import { sha256 } from '@/lib/crypto';
import { prisma } from '@/lib/prisma';

export const dynamic = 'force-dynamic';
export const metadata: Metadata = { title: 'Admin security' };

export default async function AdminSecurityPage() {
  const viewer = await requireAdminPage();
  const store = await cookies();
  const currentHash = sha256(store.get(SESSION_COOKIE)?.value ?? '');
  const sessions = await prisma.session.findMany({
    where: { userId: viewer.id, expiresAt: { gt: new Date() } },
    orderBy: { createdAt: 'desc' },
    take: 25,
  });
  const rows: SessionRow[] = sessions.map((session) => ({
    id: session.id,
    ip: session.ip,
    userAgent: session.userAgent,
    createdAt: session.createdAt.toISOString(),
    expiresAt: session.expiresAt.toISOString(),
    current: session.tokenHash === currentHash,
  }));

  return (
    <div>
      <PageHeader title="Password &amp; Security" description="Change the administrator password, enable two-factor authentication and review active sessions. Change the initial password here after first sign-in." />
      <div className="space-y-6">
        <PasswordForm />
        <TwoFactorPanel enabled={viewer.twoFactorEnabled} email={viewer.email} />
        <SessionsManager sessions={rows} />
        <div className="rounded-2xl border border-line bg-card px-4 py-3.5 text-xs leading-relaxed text-muted shadow-soft">
          Every password change and session revocation is written to the audit log. Other sessions are signed out when the password changes.
        </div>
      </div>
    </div>
  );
}
