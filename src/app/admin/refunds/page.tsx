import type { Metadata } from 'next';
import { RefundsAdmin } from '@/components/admin/admin-ops';
import { PageHeader } from '@/components/ui';
import { canViewSection, requireAdminPage } from '@/lib/admin';

export const dynamic = 'force-dynamic';
export const metadata: Metadata = { title: 'Admin Refunds' };

export default async function AdminRefundsPage() {
  const viewer = await requireAdminPage();
  return (
    <div>
      <PageHeader title="Refunds" description="Review customer refund requests, approve partial or full refunds to the wallet, reject with a reason and keep a complete audit trail. Refunds are never allowed to exceed the order's captured amount." />
      {canViewSection(viewer, 'refunds') ? <RefundsAdmin /> : <div className="card-base p-6 text-sm text-muted">Your role does not include orders.manage.</div>}
    </div>
  );
}
