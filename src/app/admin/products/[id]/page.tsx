import Link from 'next/link';
import { notFound } from 'next/navigation';
import type { Metadata } from 'next';
import { ArrowLeft } from 'lucide-react';
import { ProductEditor } from '@/components/admin/products-admin';
import { PageHeader } from '@/components/ui';
import { canViewSection, requireAdminPage } from '@/lib/admin';
import { loadAdminProduct, loadPanelOptions, loadSupplierOptions } from '@/lib/admin-products';

export const dynamic = 'force-dynamic';
export const metadata: Metadata = { title: 'Edit Product' };

export default async function AdminEditProductPage({ params }: { params: Promise<{ id: string }> }) {
  const viewer = await requireAdminPage();
  if (!canViewSection(viewer, 'products')) notFound();
  const { id } = await params;
  const [product, panels, suppliers] = await Promise.all([loadAdminProduct(id), loadPanelOptions(), loadSupplierOptions()]);
  if (!product) notFound();
  return (
    <div>
      <Link href="/admin/products" className="mb-4 inline-flex items-center gap-1.5 text-sm font-semibold text-muted transition hover:text-ink"><ArrowLeft className="h-4 w-4" /> All products</Link>
      <PageHeader eyebrow="Edit product" title={product.name} description={`Slug ${product.slug} · ${product.category.replace('_', ' ')} · ${product.fulfillment} fulfilment. Changes apply to new quotes immediately; existing orders keep the prices and configuration they were placed with.`} />
      <ProductEditor key={`${product.id}-${product.isActive}-${product.configurations.length}-${product.addons.length}`} product={product} panels={panels} suppliers={suppliers} />
    </div>
  );
}
