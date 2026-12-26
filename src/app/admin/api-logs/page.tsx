import type { Metadata } from 'next';
import { Code2 } from 'lucide-react';
import { Badge, EmptyState, PageHeader } from '@/components/ui';
import { canViewSection, requireAdminPage } from '@/lib/admin';
import { formatDateTime } from '@/lib/format';
import { prisma } from '@/lib/prisma';
import { parsePageParams } from '@/lib/pagination';
import { Pagination } from '@/components/pagination';

export const dynamic = 'force-dynamic';
export const metadata: Metadata = { title: 'Admin API Logs' };

export default async function AdminApiLogsPage({ searchParams }: { searchParams: Promise<{ page?: string; limit?: string }> }) {
  const viewer = await requireAdminPage();
  if (!canViewSection(viewer, 'api-logs')) return <div className="card-base"><EmptyState icon={Code2} title="No access" description="Your role does not include logs.view." /></div>;
  const { page: pageParam, limit: limitParam } = await searchParams;
  const { page, limit, skip, totalPages } = parsePageParams({ page: pageParam, limit: limitParam }, { defaultLimit: 50 });
  const [logs, total] = await Promise.all([
    prisma.apiLog.findMany({ orderBy: { createdAt: 'desc' }, skip, take: limit }),
    prisma.apiLog.count(),
  ]);
  return (
    <div>
      <PageHeader title="API Logs" description="Outbound and inbound provider calls for Pterodactyl, FamGateway, NOWPayments, exchange rates and the reseller API. Secrets and request bodies are never logged here." />
      {logs.length === 0 ? <div className="card-base"><EmptyState icon={Code2} title="No API calls logged yet" description="Calls appear here when a panel is tested or synced, a payment session is created, a webhook arrives or a reseller uses the API." /></div> : (
        <div className="card-base overflow-x-auto">
          <table className="w-full min-w-[760px] text-left text-xs">
            <thead><tr className="border-b border-line bg-elevated/40 text-[10px] font-bold uppercase tracking-wider text-muted"><th className="px-4 py-3">Time</th><th className="px-4 py-3">Source</th><th className="px-4 py-3">Method</th><th className="px-4 py-3">Path</th><th className="px-4 py-3">Status</th><th className="px-4 py-3">Duration</th><th className="px-4 py-3">Error</th></tr></thead>
            <tbody>
              {logs.map((log) => (
                <tr key={log.id} className="border-b border-line/60 align-top last:border-0">
                  <td className="whitespace-nowrap px-4 py-3 text-[11px] text-muted">{formatDateTime(log.createdAt)}</td>
                  <td className="px-4 py-3"><Badge variant="outline">{log.source}</Badge></td>
                  <td className="px-4 py-3 font-mono text-[11px] font-bold text-ink">{log.method}</td>
                  <td className="max-w-[260px] break-all px-4 py-3 font-mono text-[10px] text-muted">{log.path}{log.reference ? ` · ${log.reference}` : ''}</td>
                  <td className="px-4 py-3"><Badge variant={log.ok ? 'success' : 'danger'}>{log.statusCode ?? (log.ok ? 'OK' : 'ERR')}</Badge></td>
                  <td className="whitespace-nowrap px-4 py-3 text-[11px] text-muted">{log.durationMs !== null ? `${log.durationMs} ms` : '—'}</td>
                  <td className="max-w-[260px] break-words px-4 py-3 text-[11px] text-warning">{log.error ?? '—'}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
      <Pagination page={page} pages={totalPages(total)} basePath="/admin/api-logs" />
    </div>
  );
}
