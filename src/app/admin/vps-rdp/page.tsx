import type { Metadata } from 'next';
import { ProductsAdmin } from '@/components/admin/products-admin';
import { EmptyState, PageHeader } from '@/components/ui';
import { canViewSection, requireAdminPage } from '@/lib/admin';
import { loadAdminProducts } from '@/lib/admin-products';

export const dynamic = 'force-dynamic';
export const metadata: Metadata = { title: 'Admin VPS & RDP Plans' };

export default async function AdminVpsRdpPlansPage() {
  const viewer = await requireAdminPage();
  if (!canViewSection(viewer, 'products')) return <div className="card-base"><EmptyState icon={null as never} title="No access" description="Your role does not include products.manage." /></div>;
  const products = await loadAdminProducts(['LINUX_VPS', 'RDP', 'WINDOWS_VPS', 'DEDICATED']);
  return (
    <div>
      <PageHeader title="VPS / RDP Plans" description="Linux VPS, Windows VPS, Windows RDP and dedicated server products. Set retail prices, supplier cost and profit margin, locations and operating systems. These products use manual or supplier fulfilment." />
      <ProductsAdmin products={products} filterCategories={['LINUX_VPS', 'RDP', 'WINDOWS_VPS', 'DEDICATED']} />
    </div>
  );
}
