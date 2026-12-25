import type { Metadata } from 'next';
import { GatewaysAdmin } from '@/components/admin/admin-modules';
import { PageHeader } from '@/components/ui';
import { canViewSection, requireAdminPage } from '@/lib/admin';

export const dynamic = 'force-dynamic';
export const metadata: Metadata = { title: 'Admin Payment Gateways' };

export default async function AdminGatewaysPage() {
  const viewer = await requireAdminPage();
  return (
    <div>
      <PageHeader title="Payment Gateways" description="Configure the modular payment layer: FamGateway for INR UPI and NOWPayments for cryptocurrency. Wallet payments are always available and settle in USD. All secrets stay encrypted on the server." />
      {canViewSection(viewer, 'gateways') ? <GatewaysAdmin mode="all" /> : <div className="card-base p-6 text-sm text-muted">Your role does not include payments.manage.</div>}
    </div>
  );
}
