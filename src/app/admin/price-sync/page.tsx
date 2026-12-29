import type { Metadata } from 'next';
import { PriceSyncAdmin } from '@/components/admin/price-sync-admin';
import { PageHeader } from '@/components/ui';
import { canViewSection, requireAdminPage } from '@/lib/admin';

export const dynamic = 'force-dynamic';
export const metadata: Metadata = { title: 'Price Sync Health' };

export default async function AdminPriceSyncPage() {
  const viewer = await requireAdminPage();
  return (
    <div>
      <PageHeader title="Price Sync Health" description="24-hour supplier cost price sync status, guardrails and approval queue. Without a configured legitimate price source, no prices change." />
      {canViewSection(viewer, 'price-sync') ? <PriceSyncAdmin /> : <div className="card-base p-6 text-sm text-muted">Your role does not include settings.manage.</div>}
    </div>
  );
}
