import type { Metadata } from 'next';
import { Activity, AlertTriangle, CheckCircle2, Clock, Database, Globe2, Mail, Server, XCircle } from 'lucide-react';
import { Badge, PageHeader, Skeleton } from '@/components/ui';
import { canViewSection, requireAdminPage } from '@/lib/admin';
import { formatDateTime, relativeTime } from '@/lib/format';
import { getServiceHealth } from '@/lib/health';

export const dynamic = 'force-dynamic';
export const metadata: Metadata = { title: 'Service Health' };

function healthTone(ok: boolean) {
  return ok ? 'success' : 'danger';
}

export default async function AdminHealthPage() {
  const viewer = await requireAdminPage();
  if (!canViewSection(viewer, 'health')) {
    return <div className="card-base p-6 text-sm text-muted">Your role does not include logs.view.</div>;
  }
  const health = await getServiceHealth();
  const providerOnline = health.providers.filter((provider) => provider.isActive && provider.lastStatus && !String(provider.lastStatus).includes('FAIL') && !String(provider.lastStatus).includes('ERROR'));
  const panelOnline = health.panels.filter((panel) => panel.isActive && panel.lastStatus && !String(panel.lastStatus).includes('FAIL') && !String(panel.lastStatus).includes('ERROR'));
  const lastSync = health.panels.reduce<Date | null>((latest, panel) => (panel.lastTestedAt && (!latest || panel.lastTestedAt > latest) ? panel.lastTestedAt : latest), null);

  const cards = [
    { label: 'Database', value: health.database.ok ? `${health.database.latencyMs ?? '—'} ms` : 'Unreachable', sub: health.database.ok ? 'Live SELECT 1 latency' : health.database.error ?? 'Query failed', ok: health.database.ok, icon: Database },
    { label: 'Redis cache', value: !health.redis.configured ? 'Not configured' : health.redis.reachable ? 'Reachable' : 'Fallback active', sub: health.redis.configured ? `Hit ratio ${Math.round(health.redis.cache.hitRatio * 100)}% · ${health.redis.cache.memoryEntries} local keys` : 'Using in-process cache fallback', ok: health.redis.configured ? health.redis.reachable : false, neutral: !health.redis.configured, icon: Activity },
    { label: 'Email provider', value: health.email.configured ? health.email.provider.toUpperCase() : 'Not configured', sub: health.email.configured ? 'Outbound email configured' : 'Invites, OTP and receipts cannot be delivered live', ok: health.email.configured, neutral: !health.email.configured, icon: Mail },
    { label: 'Payment gateways', value: `${health.gateways.famgateway.enabled && health.gateways.famgateway.configured ? 1 : 0} + ${health.gateways.nowpayments.enabled && health.gateways.nowpayments.configured ? 1 : 0} enabled`, sub: `FamGateway ${health.gateways.famgateway.configured ? 'key saved' : 'no key'} · NOWPayments ${health.gateways.nowpayments.configured ? 'configured' : 'not configured'}`, ok: (health.gateways.famgateway.enabled && health.gateways.famgateway.configured) || (health.gateways.nowpayments.enabled && health.gateways.nowpayments.configured), neutral: true, icon: Globe2 },
    { label: 'Provisioning success', value: health.provisioning.successRate === null ? 'No data' : `${health.provisioning.successRate}%`, sub: `${health.provisioning.active} active · ${health.provisioning.failed} failed · ${health.provisioning.inProgress} in progress`, ok: health.provisioning.failed === 0, neutral: health.provisioning.totalPaidOrders === 0, icon: Server },
    { label: 'Background jobs', value: `${health.jobs.failed} failed`, sub: `${health.jobs.pending} pending · ${health.jobs.processing} processing · ${health.jobs.deadLetter} dead-letter`, ok: health.jobs.failed === 0 && health.jobs.deadLetter === 0, neutral: health.jobs.failed === 0 && health.jobs.deadLetter === 0 && health.jobs.pending === 0, icon: Clock },
    { label: 'API calls (24h)', value: `${health.api.calls24h}`, sub: `${health.api.errors24h} errors${health.api.errorRate !== null ? ` · ${health.api.errorRate}% error rate` : ''}${health.api.avgMs !== null ? ` · avg ${health.api.avgMs} ms` : ''}`, ok: health.api.errors24h === 0, neutral: health.api.calls24h === 0, icon: Activity },
    { label: 'Webhook failures', value: `${health.webhooks.failed + health.webhooks.invalidSignature}`, sub: `${health.webhooks.processed} processed · ${health.webhooks.received} pending · ${health.webhooks.invalidSignature} invalid signatures`, ok: health.webhooks.failed + health.webhooks.invalidSignature === 0, neutral: health.webhooks.failed + health.webhooks.invalidSignature === 0, icon: AlertTriangle },
  ];

  return (
    <div>
      <PageHeader title="Service Health" description={`Real operational signals collected at ${formatDateTime(health.checkedAt)}. Every value comes from live database queries, provider state or configuration — nothing is hardcoded.`} />

      <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        {cards.map((card) => (
          <div key={card.label} className="card-base p-4">
            <div className="flex items-start justify-between gap-2">
              <span className={`flex h-9 w-9 items-center justify-center rounded-xl border ${card.neutral ? 'border-line bg-elevated text-muted' : card.ok ? 'border-brand/25 bg-brand-soft text-brand' : 'border-danger/25 bg-danger/10 text-danger'}`}><card.icon className="h-4 w-4" /></span>
              <Badge variant={card.neutral ? 'neutral' : healthTone(card.ok)}>{card.neutral ? 'Info' : card.ok ? 'OK' : 'Attention'}</Badge>
            </div>
            <p className="mt-3 font-display text-xl font-extrabold tracking-tight text-ink">{card.value}</p>
            <p className="mt-0.5 text-xs font-bold text-ink/90">{card.label}</p>
            <p className="mt-0.5 text-[10px] leading-relaxed text-muted">{card.sub}</p>
          </div>
        ))}
      </div>

      <div className="mt-6 grid gap-6 xl:grid-cols-2">
        <section className="card-base overflow-hidden">
          <div className="border-b border-line px-5 py-4"><h2 className="font-display text-base font-bold text-ink">Hosting providers</h2><p className="mt-0.5 text-xs text-muted">Supplier drivers, priority order, response times and error counters. {providerOnline.length} of {health.providers.length} providers report a healthy last test; unverified drivers stay on manual fulfilment.</p></div>
          {health.providers.length === 0 ? <p className="px-5 py-6 text-xs text-muted">No suppliers configured yet.</p> : (
            <div className="divide-y divide-line">
              {health.providers.map((provider) => (
                <div key={provider.id} className="flex flex-wrap items-center gap-3 px-5 py-3.5">
                  <div className="min-w-0 flex-1">
                    <div className="flex flex-wrap items-center gap-2"><p className="text-xs font-bold text-ink">{provider.name}</p><Badge variant="outline">{provider.driver}</Badge><Badge variant={provider.isActive ? 'success' : 'neutral'}>{provider.isActive ? 'Enabled' : 'Disabled'}</Badge><Badge variant={provider.lastStatus && !String(provider.lastStatus).includes('FAIL') ? 'success' : provider.lastStatus ? 'danger' : 'neutral'}>{provider.lastStatus ?? 'Not tested'}</Badge></div>
                    <p className="mt-0.5 text-[10px] text-muted">Priority {provider.priority} · {provider.responseTimeMs !== null ? `${provider.responseTimeMs} ms` : 'no timing yet'} · {provider.successCount} success · {provider.errorCount} error{provider.fallbackSupplierId ? ` · fallback configured` : ''} · last test {provider.lastTestedAt ? formatDateTime(provider.lastTestedAt) : 'never'}</p>
                    {provider.lastError && <p className="mt-1 text-[11px] font-semibold text-warning">{provider.lastError}</p>}
                  </div>
                </div>
              ))}
            </div>
          )}
        </section>

        <section className="card-base overflow-hidden">
          <div className="border-b border-line px-5 py-4"><h2 className="font-display text-base font-bold text-ink">Pterodactyl panels</h2><p className="mt-0.5 text-xs text-muted">{panelOnline.length} of {health.panels.length} panels report a healthy last connection test.{lastSync ? ` Last panel test ${relativeTime(lastSync)}.` : ''}</p></div>
          {health.panels.length === 0 ? <p className="px-5 py-6 text-xs text-muted">No Pterodactyl panels connected yet.</p> : (
            <div className="divide-y divide-line">
              {health.panels.map((panel) => (
                <div key={panel.id} className="flex flex-wrap items-center gap-3 px-5 py-3.5">
                  <div className="min-w-0 flex-1">
                    <div className="flex flex-wrap items-center gap-2"><p className="text-xs font-bold text-ink">{panel.name}</p><Badge variant={panel.isActive ? 'success' : 'neutral'}>{panel.isActive ? 'Active' : 'Inactive'}</Badge><Badge variant={panel.lastStatus && !String(panel.lastStatus).includes('FAIL') ? 'success' : panel.lastStatus ? 'danger' : 'neutral'}>{panel.lastStatus ?? 'Not tested'}</Badge></div>
                    <p className="mt-0.5 break-all font-mono text-[10px] text-muted">{panel.baseUrl} · last test {panel.lastTestedAt ? formatDateTime(panel.lastTestedAt) : 'never'}</p>
                    {panel.lastError && <p className="mt-1 text-[11px] font-semibold text-warning">{panel.lastError}</p>}
                  </div>
                </div>
              ))}
            </div>
          )}
        </section>

        <section className="card-base overflow-hidden">
          <div className="border-b border-line px-5 py-4"><h2 className="font-display text-base font-bold text-ink">Failed provisioning</h2><p className="mt-0.5 text-xs text-muted">Orders currently in PROVISIONING_FAILED. Retry from the order page after fixing the cause.</p></div>
          {health.provisioning.recentFailures.length === 0 ? <p className="px-5 py-6 text-xs text-muted">No failed provisioning orders.</p> : (
            <div className="divide-y divide-line">
              {health.provisioning.recentFailures.map((order) => (
                <a key={order.id} href={`/admin/orders/${order.id}`} className="block px-5 py-3.5 transition hover:bg-elevated/30">
                  <div className="flex items-center justify-between gap-2"><p className="font-mono text-xs font-bold text-brand">{order.orderNumber}</p><span className="text-[10px] text-muted">{relativeTime(order.updatedAt)}</span></div>
                  <p className="mt-1 text-[11px] text-muted">{order.error ?? 'No error message recorded.'}</p>
                </a>
              ))}
            </div>
          )}
        </section>

        <section className="card-base overflow-hidden">
          <div className="border-b border-line px-5 py-4"><h2 className="font-display text-base font-bold text-ink">Failed jobs &amp; webhooks</h2><p className="mt-0.5 text-xs text-muted">Background jobs and signed webhook events that need attention.</p></div>
          <div className="divide-y divide-line">
            {health.jobs.recentFailed.length === 0 && health.webhooks.recentFailed.length === 0 && <p className="px-5 py-6 text-xs text-muted">No failed background jobs or webhook events.</p>}
            {health.jobs.recentFailed.map((job) => (
              <div key={job.id} className="flex items-start gap-3 px-5 py-3.5">
                <XCircle className="mt-0.5 h-3.5 w-3.5 shrink-0 text-danger" />
                <div className="min-w-0 flex-1"><p className="text-xs font-bold text-ink">{job.type} <span className="font-normal text-muted">· attempt {job.attempts}</span></p><p className="mt-0.5 break-words text-[11px] text-muted">{job.error ?? 'No error message.'}</p></div>
                <span className="text-[10px] text-muted">{relativeTime(job.updatedAt)}</span>
              </div>
            ))}
            {health.webhooks.recentFailed.map((event) => (
              <div key={event.id} className="flex items-start gap-3 px-5 py-3.5">
                <AlertTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0 text-warning" />
                <div className="min-w-0 flex-1"><p className="text-xs font-bold text-ink">{event.provider} <span className="font-normal text-muted">· {event.eventType ?? 'event'}</span></p><p className="mt-0.5 break-words text-[11px] text-muted">{event.error ?? 'Signature or processing failure.'}</p></div>
                <span className="text-[10px] text-muted">{relativeTime(event.createdAt)}</span>
              </div>
            ))}
          </div>
        </section>
      </div>

      {health.api.slowestSource && (
        <p className="mt-6 flex items-start gap-2 rounded-2xl border border-line bg-card px-4 py-3.5 text-[11px] leading-relaxed text-muted shadow-soft">
          <CheckCircle2 className="mt-0.5 h-3.5 w-3.5 shrink-0 text-brand" />
          Slowest API source in the last 24 hours: <strong className="text-ink">{health.api.slowestSource.source}</strong> with an average of {health.api.slowestSource.avgMs} ms over {health.api.slowestSource.calls} call{health.api.slowestSource.calls === 1 ? '' : 's'}.
        </p>
      )}
    </div>
  );
}
