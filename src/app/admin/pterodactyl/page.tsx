import type { Metadata } from 'next';
import { PterodactylAdmin } from '@/components/admin/admin-modules';
import { PageHeader } from '@/components/ui';
import { canViewSection, requireAdminPage } from '@/lib/admin';

export const dynamic = 'force-dynamic';
export const metadata: Metadata = { title: 'Admin Pterodactyl Panels' };

export default async function AdminPterodactylPage() {
  const viewer = await requireAdminPage();
  return (
    <div>
      <PageHeader title="Pterodactyl Panels" description="Connect one or more Pterodactyl panels with the Application API for automated provisioning, plus an optional Client API key for customer console, power controls, live metrics, backups and startup settings." />
      {canViewSection(viewer, 'pterodactyl') ? <PterodactylAdmin /> : <div className="card-base p-6 text-sm text-muted">Your role does not include suppliers.manage.</div>}
    </div>
  );
}
