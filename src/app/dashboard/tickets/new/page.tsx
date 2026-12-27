import Link from 'next/link';
import { redirect } from 'next/navigation';
import type { Metadata } from 'next';
import { ArrowLeft, Info } from 'lucide-react';
import { NewTicketForm } from '@/components/tickets-client';
import { PageHeader } from '@/components/ui';
import { getViewer } from '@/lib/auth';
import { prisma } from '@/lib/prisma';

export const dynamic = 'force-dynamic';
export const metadata: Metadata = { title: 'Open a Ticket' };

export default async function NewTicketPage({ searchParams }: { searchParams: Promise<{ subject?: string; department?: string; service?: string }> }) {
  const viewer = await getViewer();
  if (!viewer) redirect('/login?next=/dashboard/tickets/new');
  const query = await searchParams;
  const services = await prisma.hostingService.findMany({ where: { userId: viewer.id, archivedAt: null }, orderBy: { createdAt: 'desc' }, select: { id: true, name: true } });
  return (
    <div>
      <Link href="/dashboard/tickets" className="mb-4 inline-flex items-center gap-1.5 text-sm font-semibold text-muted transition hover:text-ink"><ArrowLeft className="h-4 w-4" /> All tickets</Link>
      <PageHeader title="Open a support ticket" description="Tell us what is happening and we will route it to the right team. Technical issues go to engineers; invoice questions go to billing." />
      <div className="grid gap-6 xl:grid-cols-[1.3fr_0.7fr]">
        <NewTicketForm services={services} defaults={{ subject: query.subject, department: query.department, serviceId: query.service }} />
        <aside className="space-y-4">
          <div className="card-base p-5 text-xs leading-relaxed text-muted">
            <h2 className="flex items-center gap-2 font-display text-sm font-bold text-ink"><Info className="h-4 w-4 text-brand" /> Help us resolve it faster</h2>
            <ul className="mt-3 list-disc space-y-2 pl-4">
              <li>Include your service name, order or invoice number when relevant.</li>
              <li>Share the exact error message, what you expected and what you tried.</li>
              <li>For Pterodactyl issues, mention whether the server starts and what the console shows.</li>
              <li>Never send passwords, API keys, card details or crypto seed phrases.</li>
            </ul>
          </div>
          <div className="card-base p-5 text-xs leading-relaxed text-muted">
            <h2 className="font-display text-sm font-bold text-ink">What happens next?</h2>
            <p className="mt-2">Your ticket is created as <strong className="text-ink">Open</strong>. Staff get a notification immediately. When support answers, the status becomes <strong className="text-ink">Answered</strong> and you can reply from the ticket page.</p>
          </div>
        </aside>
      </div>
    </div>
  );
}
