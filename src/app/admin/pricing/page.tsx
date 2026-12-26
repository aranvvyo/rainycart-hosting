import type { Metadata } from 'next';
import { PricingTiersAdmin } from '@/components/admin/admin-site';
import { PageHeader } from '@/components/ui';
import { canViewSection, requireAdminPage } from '@/lib/admin';
import { getPricingTierConfig } from '@/lib/pricing-tiers-server';

export const dynamic = 'force-dynamic';
export const metadata: Metadata = { title: 'Pricing Profiles' };

export default async function AdminPricingPage() {
  const viewer = await requireAdminPage();
  const initial = await getPricingTierConfig();
  return (
    <div>
      <PageHeader
        title="Pricing Profiles"
        description="Five customer pricing tiers: Starter, Basic, Pro, Business and Enterprise. Control multipliers, eligibility, benefits and limits. Every checkout total is recalculated on the server."
      />
      {canViewSection(viewer, 'settings') ? <PricingTiersAdmin initial={initial} /> : <div className="card-base p-6 text-sm text-muted">Your role does not include settings.manage.</div>}
    </div>
  );
}
