import type { Metadata } from 'next';
import { ProductsAdmin } from '@/components/admin/products-admin';
import { EmptyState, PageHeader } from '@/components/ui';
import { canViewSection, requireAdminPage } from '@/lib/admin';
import { loadAdminProducts } from '@/lib/admin-products';

export const dynamic = 'force-dynamic';
export const metadata: Metadata = { title: 'Admin Game Server Plans' };

export default async function AdminGameServerPlansPage() {
  const viewer = await requireAdminPage();
  if (!canViewSection(viewer, 'products')) return <div className="card-base"><EmptyState icon={null as never} title="No access" description="Your role does not include products.manage." /></div>;
  const products = await loadAdminProducts(['GAME_SERVER', 'MINECRAFT']);
  return (
    <div>
      <PageHeader title="Game Server Plans" description="Minecraft Java, Bedrock and other Pterodactyl game products. Edit a product to map it to a panel, location, nest and egg. Ordering stays closed until that mapping is complete." />
      <ProductsAdmin products={products} filterCategories={['GAME_SERVER', 'MINECRAFT']} />
    </div>
  );
}
