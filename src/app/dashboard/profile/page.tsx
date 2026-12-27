import { redirect } from 'next/navigation';
import type { Metadata } from 'next';
import { CheckCircle2, MailWarning } from 'lucide-react';
import { AvatarUploader, EmailChangeForm, ProfileForm } from '@/components/account-client';
import { ResendVerificationButton } from '@/components/resend-verification';
import { Badge, PageHeader } from '@/components/ui';
import { getViewer } from '@/lib/auth';
import { formatDate } from '@/lib/format';

export const dynamic = 'force-dynamic';
export const metadata: Metadata = { title: 'Profile' };

export default async function ProfilePage() {
  const viewer = await getViewer();
  if (!viewer) redirect('/login?next=/dashboard/profile');
  const avatarUrl = viewer.avatarUpdatedAt ? `/api/account/avatar/${viewer.id}?v=${viewer.avatarUpdatedAt.getTime()}` : null;
  return (
    <div>
      <PageHeader title="Profile" description="Your identity, contact details and account status. These details appear on invoices and help our team reach you about billing or support." />
      <div className="grid gap-6 xl:grid-cols-[1.2fr_0.8fr]">
        <div className="space-y-6">
          <ProfileForm initial={{ name: viewer.name, displayName: viewer.displayName ?? '', timezone: viewer.timezone, phone: viewer.phone ?? '', country: viewer.country ?? '', email: viewer.email }} />
          <EmailChangeForm email={viewer.email} pendingEmail={viewer.pendingEmail} />
        </div>
        <div className="space-y-5">
          <AvatarUploader name={viewer.displayName || viewer.name} initialUrl={avatarUrl} />
          <div className="card-base p-5 sm:p-6">
            <h2 className="font-display text-base font-bold text-ink">Account overview</h2>
            <dl className="mt-4 space-y-3 text-xs">
              <div className="flex items-center justify-between gap-3"><dt className="text-muted">Account role</dt><dd><Badge variant="outline">{viewer.role.name}</Badge></dd></div>
              <div className="flex items-center justify-between gap-3"><dt className="text-muted">Account status</dt><dd><Badge variant={viewer.status === 'ACTIVE' ? 'success' : 'danger'}>{viewer.status}</Badge></dd></div>
              <div className="flex items-center justify-between gap-3"><dt className="text-muted">Member since</dt><dd className="font-semibold text-ink">{formatDate(viewer.createdAt)}</dd></div>
              <div className="flex items-center justify-between gap-3"><dt className="text-muted">Display currency</dt><dd className="font-semibold text-ink">{viewer.currency}</dd></div>
              <div className="flex items-center justify-between gap-3"><dt className="text-muted">Timezone</dt><dd className="font-semibold text-ink">{viewer.timezone.replace(/_/g, ' ')}</dd></div>
              <div className="flex items-center justify-between gap-3"><dt className="text-muted">Two-factor auth</dt><dd><Badge variant={viewer.twoFactorEnabled ? 'success' : 'neutral'}>{viewer.twoFactorEnabled ? 'Enabled' : 'Off'}</Badge></dd></div>
            </dl>
          </div>
          <div className={`card-base p-5 sm:p-6 ${viewer.emailVerifiedAt ? '' : 'border-warning/35'}`}>
            <h2 className="flex items-center gap-2 font-display text-base font-bold text-ink">{viewer.emailVerifiedAt ? <CheckCircle2 className="h-4 w-4 text-brand" /> : <MailWarning className="h-4 w-4 text-warning" />} Email verification</h2>
            {viewer.emailVerifiedAt ? (
              <p className="mt-2 text-xs leading-relaxed text-muted">Your email <strong className="text-ink">{viewer.email}</strong> was verified on {formatDate(viewer.emailVerifiedAt)}.</p>
            ) : (
              <>
                <p className="mt-2 text-xs leading-relaxed text-muted">Verify <strong className="text-ink">{viewer.email}</strong> to place orders, add wallet funds and apply for the affiliate program.</p>
                <ResendVerificationButton />
              </>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
