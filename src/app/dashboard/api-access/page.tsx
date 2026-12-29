import Link from 'next/link';
import { redirect } from 'next/navigation';
import type { Metadata } from 'next';
import { ArrowRight, Code2, KeyRound, ShieldCheck, Terminal } from 'lucide-react';
import { Badge, ButtonLink, PageHeader } from '@/components/ui';
import { getViewer } from '@/lib/auth';
import { prisma } from '@/lib/prisma';

export const dynamic = 'force-dynamic';
export const metadata: Metadata = { title: 'API Access' };

export default async function ApiAccessPage() {
  const viewer = await getViewer();
  if (!viewer) redirect('/login?next=/dashboard/api-access');
  const reseller = await prisma.reseller.findUnique({ where: { userId: viewer.id }, include: { apiKeys: { where: { isActive: true } } } });

  return (
    <div>
      <PageHeader title="API Access" description="Programmatic access to Swappy is available through the Partner API for approved partners. Customer accounts never receive upstream infrastructure credentials." />

      <div className="grid gap-6 xl:grid-cols-[1.2fr_0.8fr]">
        <div className="space-y-6">
          <section className="card-base p-5 sm:p-6">
            <div className="flex flex-wrap items-start justify-between gap-3">
              <div>
                <h2 className="flex items-center gap-2 font-display text-base font-bold text-ink"><KeyRound className="h-4 w-4 text-brand" /> Partner API</h2>
                <p className="mt-1.5 max-w-xl text-xs leading-relaxed text-muted">Approved partners can create orders, list products and check order status through a REST API authenticated with partner API keys. Requests are rate limited per key and logged. Wholesale pricing and your partner wallet apply automatically.</p>
              </div>
              {reseller ? <Badge variant={reseller.status === 'ACTIVE' ? 'success' : 'warning'}>{reseller.status}</Badge> : <Badge variant="outline">Not a partner</Badge>}
            </div>
            <div className="mt-5 flex flex-wrap gap-2">
              {reseller?.status === 'ACTIVE' ? (
                <ButtonLink href="/reseller/dashboard" size="md">Open reseller dashboard <ArrowRight className="h-4 w-4" /></ButtonLink>
              ) : (
                <ButtonLink href="/partners" size="md">Explore the partner program <ArrowRight className="h-4 w-4" /></ButtonLink>
              )}
              <ButtonLink href="/reseller/docs" size="md" variant="secondary"><Code2 className="h-4 w-4" /> API documentation</ButtonLink>
            </div>
          </section>

          <section className="card-base p-5 sm:p-6">
            <h2 className="flex items-center gap-2 font-display text-base font-bold text-ink"><Terminal className="h-4 w-4 text-brand" /> What you can do without API keys</h2>
            <ul className="mt-4 space-y-3 text-xs leading-relaxed text-muted">
              <li className="flex items-start gap-2.5"><ShieldCheck className="mt-0.5 h-4 w-4 shrink-0 text-brand" /> Manage game servers from the service page: power actions, live console, metrics, backups, startup variables and file listing. Session tokens are issued server-side after an ownership check, so no panel credentials ever reach your browser.</li>
              <li className="flex items-start gap-2.5"><ShieldCheck className="mt-0.5 h-4 w-4 shrink-0 text-brand" /> Reveal VPS/RDP credentials encrypted at rest. Every reveal is rate limited and written to the audit log.</li>
              <li className="flex items-start gap-2.5"><ShieldCheck className="mt-0.5 h-4 w-4 shrink-0 text-brand" /> Automate billing through the dashboard or contact us for a custom enterprise integration.</li>
            </ul>
          </section>
        </div>

        <aside className="space-y-4">
          <div className="card-base p-5 text-xs leading-relaxed text-muted">
            <h2 className="font-display text-sm font-bold text-ink">Security model</h2>
            <p className="mt-2">Upstream infrastructure credentials and payment gateway secrets are encrypted on the server and are never exposed to customers or partners. Partner keys only allow access to that partner&apos;s own orders and services.</p>
            <Link href="/reseller/docs" className="mt-3 inline-flex items-center gap-1 font-bold text-brand hover:underline">Read the API reference <ArrowRight className="h-3.5 w-3.5" /></Link>
          </div>
        </aside>
      </div>
    </div>
  );
}
