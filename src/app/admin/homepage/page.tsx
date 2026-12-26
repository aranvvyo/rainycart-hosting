import type { Metadata } from 'next';
import { HomepageAdmin } from '@/components/admin/admin-site';
import { PageHeader } from '@/components/ui';
import { canViewSection, requireAdminPage } from '@/lib/admin';
import { getHomepageContent } from '@/lib/homepage-server';

export const dynamic = 'force-dynamic';
export const metadata: Metadata = { title: 'Homepage & SEO' };

export default async function AdminHomepagePage() {
  const viewer = await requireAdminPage();
  const initial = await getHomepageContent();
  return (
    <div>
      <PageHeader
        title="Homepage &amp; SEO"
        description="Edit the announcement bar, hero heading, hero text, call-to-action buttons, SEO metadata and contact details. Saved content is read from the database, so the public website updates without a code change."
      />
      {canViewSection(viewer, 'settings') ? <HomepageAdmin initial={initial} /> : <div className="card-base p-6 text-sm text-muted">Your role does not include settings.manage.</div>}
    </div>
  );
}
