import type { Metadata } from 'next';
import { SettingsAdmin, type SettingsInitial } from '@/components/admin/admin-growth';
import { PageHeader } from '@/components/ui';
import { canViewSection, requireAdminPage } from '@/lib/admin';
import { getSetting } from '@/lib/settings';

export const dynamic = 'force-dynamic';
export const metadata: Metadata = { title: 'Admin Settings' };

export default async function AdminSettingsPage() {
  const viewer = await requireAdminPage();
  const [siteName, supportEmail, taxPercent, invoiceFooter, checkoutNotice, testimonials] = await Promise.all([
    getSetting<string>('siteName', 'RainyCart Hosting'),
    getSetting<string>('supportEmail', 'support@rainycart.host'),
    getSetting<number>('taxPercent', 0),
    getSetting<string>('invoiceFooter', ''),
    getSetting<string>('checkoutNotice', ''),
    getSetting<SettingsInitial['testimonials']>('testimonials', []),
  ]);
  const initial: SettingsInitial = { siteName, supportEmail, taxPercent: Number(taxPercent) || 0, invoiceFooter, checkoutNotice, testimonials: Array.isArray(testimonials) ? testimonials : [] };
  return (
    <div>
      <PageHeader title="Settings" description="Store-wide configuration for branding, billing defaults and homepage testimonials. Payment keys and exchange-rate margins have their own dedicated pages." />
      {canViewSection(viewer, 'settings') ? <SettingsAdmin initial={initial} /> : <div className="card-base p-6 text-sm text-muted">Your role does not include settings.manage.</div>}
    </div>
  );
}
