import type { Metadata } from 'next';
import { PaymentMaintenanceAdmin } from '@/components/admin/payment-maintenance';
import { PageHeader } from '@/components/ui';
import { canViewSection, requireAdminPage } from '@/lib/admin';

export const dynamic = 'force-dynamic';
export const metadata: Metadata = { title: 'Payment Maintenance' };

export default async function AdminPaymentMaintenancePage() {
  const viewer = await requireAdminPage();
  return (
    <div>
      <PageHeader title="Payment Maintenance" description="Separate server-enforced controls for Crypto and INR payment availability. Changes need a reason and confirmation, and are written to the audit log with old and new values." />
      {canViewSection(viewer, 'payment-maintenance') ? <PaymentMaintenanceAdmin /> : <div className="card-base p-6 text-sm text-muted">Your role does not include payments.manage.</div>}
    </div>
  );
}
