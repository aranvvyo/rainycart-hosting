import type { Metadata } from 'next';
import { GatewaysAdmin } from '@/components/admin/admin-modules';
import { PageHeader } from '@/components/ui';
import { canViewSection, requireAdminPage } from '@/lib/admin';

export const dynamic = 'force-dynamic';
export const metadata: Metadata = { title: 'Admin Cryptocurrency' };

export default async function AdminCryptoPage() {
  const viewer = await requireAdminPage();
  return (
    <div>
      <PageHeader title="Cryptocurrency Payments" description="Configure NOWPayments hosted crypto invoices. Supported coins and networks are selected inside your NOWPayments account; this store never invents wallet addresses, exchange rates or confirmations." />
      {canViewSection(viewer, 'crypto') ? <GatewaysAdmin mode="nowpayments" /> : <div className="card-base p-6 text-sm text-muted">Your role does not include payments.manage.</div>}
    </div>
  );
}
