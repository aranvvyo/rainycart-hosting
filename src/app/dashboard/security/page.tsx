import { cookies } from 'next/headers';
import { redirect } from 'next/navigation';
import type { Metadata } from 'next';
import { PasswordForm, SessionsManager, TwoFactorPanel, type SessionRow } from '@/components/account-client';
import { PageHeader } from '@/components/ui';
import { getViewer, SESSION_COOKIE } from '@/lib/auth';
import { sha256 } from '@/lib/crypto';
import { prisma } from '@/lib/prisma';

export const dynamic = 'force-dynamic';
export const metadata: Metadata = { title: 'Security' };

export default async function SecurityPage() {
  const viewer = await getViewer();
  if (!viewer) redirect('/login?next=/dashboard/security');
  const store = await cookies();
  const currentHash = sha256(store.get(SESSION_COOKIE)?.value ?? '');
  const sessions = await prisma.session.findMany({ where: { userId: viewer.id, expiresAt: { gt: new Date() } }, orderBy: { createdAt: 'desc' }, take: 25 });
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
      <PageHeader title="Security" description="Protect your account with a strong password, two-factor authentication and session control. Every change is written to the audit log." />
      <div className="space-y-6">
        <TwoFactorPanel enabled={viewer.twoFactorEnabled} email={viewer.email} />
        <PasswordForm />
        <SessionsManager sessions={rows} />
        <div className="rounded-2xl border border-line bg-card px-4 py-3.5 text-xs leading-relaxed text-muted shadow-soft">
          RainyCart staff never ask for your password or 2FA code. Payment provider keys, Pterodactyl Application API keys and supplier credentials are stored encrypted on the server and are never sent to your browser.
        </div>
      </div>
    </div>
  );
}
