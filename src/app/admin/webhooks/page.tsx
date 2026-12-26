import type { Metadata } from 'next';
import { Webhook } from 'lucide-react';
import { Badge, EmptyState, PageHeader } from '@/components/ui';
import { canViewSection, requireAdminPage } from '@/lib/admin';
import { formatDateTime } from '@/lib/format';
import { prisma } from '@/lib/prisma';
import { parsePageParams } from '@/lib/pagination';
import { Pagination } from '@/components/pagination';

export const dynamic = 'force-dynamic';
export const metadata: Metadata = { title: 'Admin Webhooks' };

export default async function AdminWebhooksPage({ searchParams }: { searchParams: Promise<{ page?: string; limit?: string }> }) {
  const viewer = await requireAdminPage();
  if (!canViewSection(viewer, 'webhooks')) return <div className="card-base"><EmptyState icon={Webhook} title="No access" description="Your role does not include logs.view." /></div>;
  const { page: pageParam, limit: limitParam } = await searchParams;
  const { page, limit, skip, totalPages } = parsePageParams({ page: pageParam, limit: limitParam }, { defaultLimit: 25 });
  const [webhooks, total] = await Promise.all([
    prisma.webhook.findMany({ orderBy: { createdAt: 'desc' }, skip, take: limit }),
    prisma.webhook.count(),
  ]);
  return (
    <div>
      <PageHeader title="Webhooks" description="Inbound payment webhooks from FamGateway and NOWPayments. Signatures are verified against the raw request body; failed or ignored deliveries stay recorded for investigation. Only server-side provider verification settles an order." />
      <div className="mb-5 grid gap-3 sm:grid-cols-2">
        <div className="rounded-2xl border border-line bg-card px-4 py-3.5 text-[11px] leading-relaxed text-muted shadow-soft"><strong className="font-bold text-ink">FamGateway webhook:</strong> <span className="break-all font-mono">/api/webhooks/famgateway</span><br />Header <span className="font-mono">X-FamGateway-Signature</span> = HMAC-SHA256 of the raw body with your API key. The handler then calls <span className="font-mono">/api/verify-order.php</span> before settling.</div>
        <div className="rounded-2xl border border-line bg-card px-4 py-3.5 text-[11px] leading-relaxed text-muted shadow-soft"><strong className="font-bold text-ink">NOWPayments IPN:</strong> <span className="break-all font-mono">/api/webhooks/nowpayments</span><br />Header <span className="font-mono">x-nowpayments-sig</span> = HMAC-SHA512 of the deeply key-sorted compact JSON body with your IPN secret. Only <span className="font-mono">finished</span> payments settle orders.</div>
      </div>
      {webhooks.length === 0 ? <div className="card-base"><EmptyState icon={Webhook} title="No webhook deliveries yet" description="Once a payment gateway is configured, every webhook delivery is recorded here with its signature status, event type and processing result." /></div> : (
        <div className="space-y-3">
          {webhooks.map((hook) => {
            const variant = hook.status === 'PROCESSED' ? 'success' : hook.status === 'FAILED' || hook.status === 'INVALID_SIGNATURE' ? 'danger' : hook.status === 'IGNORED' ? 'neutral' : 'warning';
            return (
              <div key={hook.id} className="card-base p-4 sm:p-5">
                <div className="flex flex-wrap items-center gap-2">
                  <Badge variant={variant}>{hook.status}</Badge>
                  <Badge variant="outline">{hook.provider}</Badge>
                  <span className="font-mono text-xs font-bold text-ink">{hook.eventType || 'unknown event'}</span>
                  {hook.reference && <span className="font-mono text-[10px] text-muted">ref {hook.reference}</span>}
                  <span className="text-[10px] text-muted">{formatDateTime(hook.createdAt)}</span>
                  {hook.processedAt && <span className="text-[10px] text-muted">· processed {formatDateTime(hook.processedAt)}</span>}
                </div>
                <p className="mt-1 break-all font-mono text-[10px] text-muted">event id: {hook.eventId} · signature {hook.signatureValid ? 'valid' : 'invalid or missing'}</p>
                {hook.error && <p className="mt-1 text-[11px] font-semibold text-warning">{hook.error}</p>}
              </div>
            );
          })}
        </div>
      )}
      <Pagination page={page} pages={totalPages(total)} basePath="/admin/webhooks" />
    </div>
  );
}
