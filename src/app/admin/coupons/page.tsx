import type { Metadata } from 'next';
import { CouponsAdmin } from '@/components/admin/admin-growth';
import { PageHeader } from '@/components/ui';
import { canViewSection, requireAdminPage } from '@/lib/admin';

export const dynamic = 'force-dynamic';
export const metadata: Metadata = { title: 'Admin Coupons' };

export default async function AdminCouponsPage() {
  const viewer = await requireAdminPage();
  return (
    <div>
      <PageHeader title="Coupons" description="Promotional codes for new orders with percentage or fixed USD discounts, minimum order values, per-customer limits and expiry dates. Usage counts update on verified payment." />
      {canViewSection(viewer, 'coupons') ? <CouponsAdmin /> : <div className="card-base p-6 text-sm text-muted">Your role does not include coupons.manage.</div>}
    </div>
  );
}
