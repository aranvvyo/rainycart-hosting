import type { Metadata } from 'next';
import { ShieldCheck } from 'lucide-react';
import { AdminTeamAdmin } from '@/components/admin/admin-ops';
import { PageHeader } from '@/components/ui';
import { canViewSection, requireAdminPage } from '@/lib/admin';

export const dynamic = 'force-dynamic';
export const metadata: Metadata = { title: 'Admin Team' };

export default async function AdminTeamPage() {
  const viewer = await requireAdminPage();
  return (
    <div>
      <PageHeader title="Team & Access" description="Invite administrators, assign staff roles, activate or suspend accounts, revoke pending invitations and review administrator login history. Customer and staff access stay separated by role permissions." />
      {canViewSection(viewer, 'admins') ? (
        <AdminTeamAdmin currentUserId={viewer.id} />
      ) : (
        <div className="card-base flex items-start gap-3 p-6 text-sm text-muted"><ShieldCheck className="mt-0.5 h-4 w-4 shrink-0 text-brand" /> Your role does not include admins.manage. Ask a Super Admin if you need to manage administrators.</div>
      )}
    </div>
  );
}
