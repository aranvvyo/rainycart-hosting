import type { Metadata } from 'next';
import { SuppliersAdmin } from '@/components/admin/admin-modules';
import { PageHeader } from '@/components/ui';
import { canViewSection, requireAdminPage } from '@/lib/admin';

export const dynamic = 'force-dynamic';
export const metadata: Metadata = { title: 'Admin Suppliers' };

export default async function AdminSuppliersPage() {
  const viewer = await requireAdminPage();
  return (
    <div>
      <PageHeader title="Suppliers" description="Modular VPS / RDP supplier framework. Store encrypted credentials, test connections and control automatic provisioning. Only verified API drivers are implemented; unverified providers use manual fulfilment." />
      {canViewSection(viewer, 'suppliers') ? <SuppliersAdmin /> : <div className="card-base p-6 text-sm text-muted">Your role does not include suppliers.manage.</div>}
    </div>
  );
}
