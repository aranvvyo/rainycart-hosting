import type { Metadata } from 'next';
import { notFound } from 'next/navigation';
import { ShieldCheck } from 'lucide-react';
import { ProductsAdmin } from '@/components/admin/products-admin';
import { EmptyState, PageHeader } from '@/components/ui';
import { canViewSection, requireAdminPage } from '@/lib/admin';
import { loadAdminProducts } from '@/lib/admin-products';

export const dynamic = 'force-dynamic';
export const metadata: Metadata = { title: 'Admin Products' };

export default async function AdminProductsPage() {
  const viewer = await requireAdminPage();
  if (!canViewSection(viewer, 'products')) return <div className="card-base"><EmptyState icon={ShieldCheck} title="No access" description="Your role does not include products.manage." /></div>;
  const products = await loadAdminProducts();
  return (
    <div>
      <PageHeader title="Products" description="Create and manage hosting products: pricing, resource configurations, add-ons, suppliers and Pterodactyl mapping. Archived products stay attached to past orders." />
      <ProductsAdmin products={products} />
    </div>
  );
}

export const revalidate = 0;
void notFound;
