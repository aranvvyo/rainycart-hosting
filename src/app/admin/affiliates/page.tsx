import type { Metadata } from 'next';
import { AffiliatesAdmin } from '@/components/admin/admin-growth';
import { PageHeader } from '@/components/ui';
import { canViewSection, requireAdminPage } from '@/lib/admin';

export const dynamic = 'force-dynamic';
export const metadata: Metadata = { title: 'Admin Affiliates' };

export default async function AdminAffiliatesPage() {
  const viewer = await requireAdminPage();
  return (
    <div>
      <PageHeader title="Affiliates" description="Review applications, approve partners and set commission rates. Referred orders credit the affiliate's USD balance automatically when a verified payment settles." />
      {canViewSection(viewer, 'affiliates') ? <AffiliatesAdmin /> : <div className="card-base p-6 text-sm text-muted">Your role does not include affiliates.manage.</div>}
    </div>
  );
}
