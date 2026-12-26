import type { Metadata } from 'next';
import { Activity } from 'lucide-react';
import { EmptyState, PageHeader } from '@/components/ui';
import { canViewSection, requireAdminPage } from '@/lib/admin';
import { formatDateTime } from '@/lib/format';
import { prisma } from '@/lib/prisma';
import { parsePageParams } from '@/lib/pagination';
import { Pagination } from '@/components/pagination';

export const dynamic = 'force-dynamic';
export const metadata: Metadata = { title: 'Admin Activity Logs' };

export default async function AdminActivityPage({ searchParams }: { searchParams: Promise<{ page?: string; limit?: string }> }) {
  const viewer = await requireAdminPage();
  if (!canViewSection(viewer, 'activity')) return <div className="card-base"><EmptyState icon={Activity} title="No access" description="Your role does not include logs.view." /></div>;
  const { page: pageParam, limit: limitParam } = await searchParams;
  const { page, limit, skip, totalPages } = parsePageParams({ page: pageParam, limit: limitParam }, { defaultLimit: 50 });
  const [logs, total] = await Promise.all([
    prisma.auditLog.findMany({ orderBy: { createdAt: 'desc' }, skip, take: limit, include: { user: { select: { name: true, email: true, role: { select: { name: true } } } } } }),
    prisma.auditLog.count(),
  ]);
  return (
    <div>
      <PageHeader title="Activity Logs" description="Immutable audit trail of authentication, orders, payments, wallet changes, product edits, customer status changes and admin actions. Each entry records who, what, when and from which IP address." />
      {logs.length === 0 ? <div className="card-base"><EmptyState icon={Activity} title="No activity recorded yet" description="Sign-ins, orders, payments and admin changes are written here automatically." /></div> : (
        <div className="card-base overflow-x-auto">
          <table className="w-full min-w-[820px] text-left text-xs">
            <thead><tr className="border-b border-line bg-elevated/40 text-[10px] font-bold uppercase tracking-wider text-muted"><th className="px-4 py-3">Time</th><th className="px-4 py-3">Actor</th><th className="px-4 py-3">Action</th><th className="px-4 py-3">Entity</th><th className="px-4 py-3">Details</th><th className="px-4 py-3">IP</th></tr></thead>
            <tbody>
              {logs.map((entry) => (
                <tr key={entry.id} className="border-b border-line/60 align-top last:border-0">
                  <td className="whitespace-nowrap px-4 py-3 text-[11px] text-muted">{formatDateTime(entry.createdAt)}</td>
                  <td className="px-4 py-3"><p className="font-semibold text-ink">{entry.user?.name ?? 'System / guest'}</p>{entry.user && <p className="text-[10px] text-muted">{entry.user.role.name} · {entry.user.email}</p>}</td>
                  <td className="px-4 py-3 font-mono text-[11px] font-bold text-brand">{entry.action}</td>
                  <td className="px-4 py-3 text-[11px] text-muted">{entry.entity ?? '—'}{entry.entityId ? <span className="block font-mono text-[10px]">{entry.entityId}</span> : null}</td>
                  <td className="max-w-[280px] px-4 py-3 font-mono text-[10px] text-muted">{entry.metadata ? JSON.stringify(entry.metadata).slice(0, 240) : '—'}</td>
                  <td className="whitespace-nowrap px-4 py-3 font-mono text-[10px] text-muted">{entry.ip ?? '—'}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
      <Pagination page={page} pages={totalPages(total)} basePath="/admin/activity" />
    </div>
  );
}
