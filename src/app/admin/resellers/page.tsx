import type { Metadata } from 'next';
import { ResellersAdmin } from '@/components/admin/admin-growth';
import { PageHeader } from '@/components/ui';
import { canViewSection, requireAdminPage } from '@/lib/admin';

export const dynamic = 'force-dynamic';
export const metadata: Metadata = { title: 'Admin Resellers' };

export default async function AdminResellersPage() {
  const viewer = await requireAdminPage();
  return (
    <div>
      <PageHeader title="Resellers" description="Approve reseller accounts, set wholesale discounts, custom margins, order limits and API rate limits, and manage reseller wallet deposits. Resellers never receive master supplier credentials." />
      {canViewSection(viewer, 'resellers') ? <ResellersAdmin /> : <div className="card-base p-6 text-sm text-muted">Your role does not include resellers.manage.</div>}
    </div>
  );
}
