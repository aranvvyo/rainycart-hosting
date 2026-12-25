import Link from 'next/link';
import type { Metadata } from 'next';
import { ArrowLeft } from 'lucide-react';
import { ProductEditor } from '@/components/admin/products-admin';
import { PageHeader } from '@/components/ui';
import { canViewSection, requireAdminPage } from '@/lib/admin';
import { loadPanelOptions, loadSupplierOptions } from '@/lib/admin-products';

export const dynamic = 'force-dynamic';
export const metadata: Metadata = { title: 'New Product' };

export default async function AdminNewProductPage() {
  const viewer = await requireAdminPage();
  const allowed = canViewSection(viewer, 'products');
  const [panels, suppliers] = await Promise.all([loadPanelOptions(), loadSupplierOptions()]);
  return (
    <div>
      <Link href="/admin/products" className="mb-4 inline-flex items-center gap-1.5 text-sm font-semibold text-muted transition hover:text-ink"><ArrowLeft className="h-4 w-4" /> All products</Link>
      <PageHeader title="New product" description="Define the product, its USD base price and how orders are fulfilled. After creating it you can add resource configurations and add-ons." />
      {allowed ? <ProductEditor panels={panels} suppliers={suppliers} /> : <div className="card-base p-6 text-sm text-muted">Your role does not include products.manage.</div>}
    </div>
  );
}
