import { redirect } from 'next/navigation';
import type { Metadata } from 'next';
import { AccountOAuthPanel, EmailChangeForm } from '@/components/account-client';
import { PageHeader } from '@/components/ui';
import { getViewer } from '@/lib/auth';
import { prisma } from '@/lib/prisma';

export const dynamic = 'force-dynamic';
export const metadata: Metadata = { title: 'Account' };

const OAUTH_NOTICES: Record<string, { ok: boolean; text: string }> = {
  state: { ok: false, text: 'That sign-in request expired or was already used. Try again.' },
  cancelled: { ok: false, text: 'Sign-in with the provider was cancelled.' },
  failed: { ok: false, text: 'We could not link that account. Try again.' },
  unavailable: { ok: false, text: 'That sign-in provider is not available right now.' },
  unverified: { ok: false, text: 'The provider email is not verified, so it cannot be linked.' },
  verify_email_first: { ok: false, text: 'Verify your email address before linking Google or Discord.' },
  email_mismatch: { ok: false, text: 'Use a Google or Discord account with the same email address as your account.' },
  already_linked: { ok: false, text: 'That provider is already linked to your account.' },
  provider_conflict: { ok: false, text: 'That provider account is already linked to another account.' },
  staff_refused: { ok: false, text: 'Staff and admin accounts cannot link Google or Discord.' },
};

export default async function AccountPage({
  searchParams,
}: {
  searchParams: Promise<{ linked?: string; oauthError?: string }>;
}) {
  const viewer = await getViewer();
  if (!viewer) redirect('/login?next=/dashboard/account');
  const params = await searchParams;
  const identities = await prisma.oAuthIdentity.findMany({
    where: { userId: viewer.id },
    orderBy: { createdAt: 'asc' },
    select: { provider: true, email: true, createdAt: true },
  });
  const hasPassword = viewer.passwordHash.startsWith('$argon2') || viewer.passwordHash.startsWith('$2');
  const linked = params.linked === 'google' || params.linked === 'discord' ? params.linked : null;
  const notice = linked
    ? { ok: true, text: `${linked === 'google' ? 'Google' : 'Discord'} was linked to your account.` }
    : params.oauthError
      ? OAUTH_NOTICES[params.oauthError] ?? { ok: false, text: 'We could not link that account. Try again.' }
      : null;

  return (
    <div>
      <PageHeader
        title="Account"
        description="Manage your sign-in email and linked Google or Discord sign-in. Your current email stays active until you confirm the code sent to the new address."
      />
      <div className="grid gap-6 xl:grid-cols-[1.2fr_0.8fr]">
        <div className="space-y-6">
          <EmailChangeForm email={viewer.email} pendingEmail={viewer.pendingEmail} />
        </div>
        <div className="space-y-6">
          <AccountOAuthPanel
            linked={identities.map((identity) => ({ provider: identity.provider, email: identity.email, createdAt: identity.createdAt.toISOString() }))}
            hasPassword={hasPassword}
            notice={notice}
          />
        </div>
      </div>
    </div>
  );
}
