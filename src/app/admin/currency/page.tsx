import type { Metadata } from 'next';
import { CurrencyAdmin } from '@/components/admin/admin-modules';
import { PageHeader } from '@/components/ui';
import { canViewSection, requireAdminPage } from '@/lib/admin';

export const dynamic = 'force-dynamic';
export const metadata: Metadata = { title: 'Admin Currency Rates' };

export default async function AdminCurrencyPage() {
  const viewer = await requireAdminPage();
  return (
    <div>
      <PageHeader title="Currency Rates" description="USD, EUR, INR, PKR and BDT. Provider rates are fetched automatically, margins apply to automatic rates, manual overrides win, and every order or invoice stores the exact conversion rate it used." />
      {canViewSection(viewer, 'currency') ? <CurrencyAdmin /> : <div className="card-base p-6 text-sm text-muted">Your role does not include settings.manage.</div>}
    </div>
  );
}
