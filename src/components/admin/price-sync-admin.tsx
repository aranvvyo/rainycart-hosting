'use client';

import { useCallback, useEffect, useState } from 'react';
import { CheckCircle2, RefreshCw, Save, TrendingUp, XCircle } from 'lucide-react';
import { Badge, Button } from '@/components/ui';
import { ActionButton, Feedback, adminApi, useAdminAction } from '@/components/admin/admin-kit';
import { formatDateTime } from '@/lib/format';

interface ProductRef { id: string; name: string; slug: string; supplierCostUsd: string | number | null; basePriceUsd: string | number }

interface PriceHealth {
  source: { url: string; apiKey?: string | null } | null;
  lastRun: { id: string; status: string; result: string; changed: number; queued: number; errors: number; message: string | null; startedAt: string; finishedAt: string | null } | null;
  pending: { id: string; productId: string; oldPriceUsd: string | number | null; proposedPriceUsd: string | number; changePercent: string | number | null; source: string; createdAt: string; product: ProductRef | null }[];
  history: { id: string; productId: string; oldPriceUsd: string | number | null; newPriceUsd: string | number; changePercent: string | number | null; source: string; reason: string | null; createdAt: string; product: ProductRef | null }[];
}

export function PriceSyncAdmin() {
  const { busy, feedback, run } = useAdminAction();
  const [data, setData] = useState<PriceHealth | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [url, setUrl] = useState('');
  const [apiKey, setApiKey] = useState('');
  const [confirmSource, setConfirmSource] = useState(false);

  const load = useCallback(async () => {
    try {
      const next = await adminApi<PriceHealth>('price-sync', 'GET');
      setData(next);
      setUrl(next.source?.url ?? '');
      setError(null);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not load price sync health.');
    }
  }, []);
  useEffect(() => {
    void load();
  }, [load]);

  if (error) return <p role="alert" className="rounded-xl border border-danger/30 bg-danger/10 px-4 py-3 text-xs font-semibold text-danger">{error}</p>;
  if (!data) return <div className="h-48 animate-pulse rounded-2xl bg-elevated" />;

  const money = (value: string | number | null | undefined) => (value === null || value === undefined ? '—' : `$${Number(value).toFixed(2)}`);

  return (
    <div className="space-y-6">
      <section className="card-base p-5 sm:p-6">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h2 className="flex items-center gap-2 font-display text-base font-bold text-ink"><TrendingUp className="h-4 w-4 text-brand" /> Price health</h2>
          <Badge variant={data.lastRun?.status === 'COMPLETED' ? 'success' : data.lastRun?.status === 'FAILED' ? 'danger' : 'neutral'}>{data.lastRun ? data.lastRun.status : 'Never run'}</Badge>
        </div>
        <div className="mt-4 grid grid-cols-2 gap-3 sm:grid-cols-3 xl:grid-cols-6">
          {[
            { label: 'Last sync', value: data.lastRun ? formatDateTime(data.lastRun.startedAt) : 'Never' },
            { label: 'Last result', value: data.lastRun ? data.lastRun.result.replaceAll('_', ' ') : '—' },
            { label: 'Number changed', value: String(data.lastRun?.changed ?? 0) },
            { label: 'Number queued', value: String(data.lastRun?.queued ?? 0) },
            { label: 'Errors', value: String(data.lastRun?.errors ?? 0) },
            { label: 'Pending approval', value: String(data.pending.length) },
          ].map((item) => (
            <div key={item.label} className="rounded-xl border border-line bg-elevated/40 px-3 py-2.5">
              <p className="text-[9px] font-bold uppercase tracking-wider text-muted">{item.label}</p>
              <p className="mt-0.5 break-words text-xs font-extrabold text-ink">{item.value}</p>
            </div>
          ))}
        </div>
        {data.lastRun?.message && <p className="mt-3 text-xs leading-relaxed text-muted">{data.lastRun.message}</p>}
        <div className="mt-4 flex flex-wrap items-center gap-2">
          <ActionButton
            size="md"
            busy={busy === 'run'}
            confirmText="Run the supplier price sync now? Changes larger than ±20% will be queued for approval, never applied automatically."
            onClick={() => run('run', async () => {
              const result = await adminApi<{ message: string | null; changed: number; queued: number; errors: number }>('price-sync/run', 'POST', {});
              await load();
              return result.message ?? `Sync finished: ${result.changed} changed, ${result.queued} queued, ${result.errors} errors.`;
            })}
          >
            <RefreshCw className="h-4 w-4" /> Run sync now
          </ActionButton>
          <span className="text-[11px] text-muted">Scheduled daily at 03:00 UTC through <code className="font-mono">/api/cron/price-sync</code> with CRON_SECRET.</span>
        </div>
        <Feedback message={feedback} />
      </section>

      <section className="card-base p-5 sm:p-6">
        <h2 className="font-display text-base font-bold text-ink">Price source (supplier cost)</h2>
        <p className="mt-1 text-xs leading-relaxed text-muted">
          No supplier endpoint is built in. The feature is blocked until you configure a legitimate HTTPS price feed. Expected JSON: <code className="font-mono">[{'{'}&quot;slug&quot;: &quot;product-slug&quot;, &quot;priceUsd&quot;: 12.50{'}'}]</code> or <code className="font-mono">{'{'}&quot;products&quot;: [...]{'}'}</code>.
          Only supplier cost is updated. Customer prices stay separate. Zero, negative or empty prices are rejected. Changes above ±20% are queued for approval. Price history is kept.
        </p>
        <form
          className="mt-4 grid gap-3 sm:grid-cols-2"
          onSubmit={(event) => {
            event.preventDefault();
            void run('source', async () => {
              await adminApi('price-sync/source', 'POST', { url: url.trim() || null, apiKey: apiKey.trim() || null, confirm: true });
              setApiKey('');
              setConfirmSource(false);
              await load();
              return url.trim() ? 'Price source saved.' : 'Price source removed. No prices will change until a source is configured.';
            });
          }}
        >
          <div><label className="mb-1 block text-[11px] font-bold text-ink" htmlFor="price-source-url">Price feed URL (HTTPS)</label><input id="price-source-url" className="input-base h-10 text-xs" value={url} onChange={(event) => setUrl(event.target.value)} placeholder="https://pricing.example.com/feed.json" maxLength={500} /></div>
          <div><label className="mb-1 block text-[11px] font-bold text-ink" htmlFor="price-source-key">Bearer token (optional)</label><input id="price-source-key" type="password" autoComplete="off" className="input-base h-10 font-mono text-xs" value={apiKey} onChange={(event) => setApiKey(event.target.value)} placeholder={data.source?.apiKey ? 'Saved — leave blank to keep' : 'Optional'} /></div>
          <label className="flex items-center gap-2 text-xs font-semibold text-ink sm:col-span-2"><input type="checkbox" checked={confirmSource} onChange={(event) => setConfirmSource(event.target.checked)} className="h-4 w-4" /> I confirm this is a legitimate price source I am allowed to use.</label>
          <div className="sm:col-span-2"><Button type="submit" size="md" disabled={busy !== null || !confirmSource}><Save className="h-4 w-4" /> {busy === 'source' ? 'Saving…' : 'Save price source'}</Button></div>
        </form>
      </section>

      <section className="card-base overflow-hidden">
        <div className="border-b border-line px-5 py-4"><h2 className="font-display text-base font-bold text-ink">Queued changes (above ±20%)</h2><p className="mt-0.5 text-xs text-muted">These changes were not applied. Approve or reject each one.</p></div>
        {data.pending.length === 0 ? <p className="px-5 py-8 text-center text-sm text-muted">No price changes are waiting for approval.</p> : (
          <div className="divide-y divide-line">
            {data.pending.map((row) => (
              <div key={row.id} className="flex flex-wrap items-center gap-x-4 gap-y-2 px-5 py-3.5">
                <div className="min-w-0 flex-1"><p className="text-sm font-bold text-ink">{row.product?.name ?? row.productId}</p><p className="mt-0.5 text-[11px] text-muted">Supplier cost {money(row.oldPriceUsd)} → {money(row.proposedPriceUsd)} ({Number(row.changePercent ?? 0).toFixed(2)}%) · queued {formatDateTime(row.createdAt)}</p></div>
                <div className="flex gap-2">
                  <ActionButton size="sm" variant="primary" busy={busy === `approve:${row.id}`} confirmText={`Apply supplier cost ${money(row.proposedPriceUsd)} for ${row.product?.name ?? 'this product'}?`} onClick={() => run(`approve:${row.id}`, async () => { await adminApi(`price-sync/${row.id}/approve`, 'POST', {}); await load(); return 'Queued price change applied and recorded in price history.'; })}><CheckCircle2 className="h-3.5 w-3.5" /> Approve</ActionButton>
                  <ActionButton size="sm" variant="secondary" busy={busy === `reject:${row.id}`} confirmText="Reject this queued price change?" onClick={() => run(`reject:${row.id}`, async () => { await adminApi(`price-sync/${row.id}/reject`, 'POST', {}); await load(); return 'Queued price change rejected.'; })}><XCircle className="h-3.5 w-3.5" /> Reject</ActionButton>
                </div>
              </div>
            ))}
          </div>
        )}
        <Feedback message={feedback} />
      </section>

      <section className="card-base overflow-hidden">
        <div className="border-b border-line px-5 py-4"><h2 className="font-display text-base font-bold text-ink">Price history</h2><p className="mt-0.5 text-xs text-muted">Latest supplier cost changes. Customer prices are shown for comparison and are never changed by the sync.</p></div>
        {data.history.length === 0 ? <p className="px-5 py-8 text-center text-sm text-muted">No price changes recorded yet.</p> : (
          <div className="divide-y divide-line">
            {data.history.map((row) => (
              <div key={row.id} className="flex flex-wrap items-center gap-x-4 gap-y-1 px-5 py-3 text-xs">
                <span className="min-w-0 flex-1 font-bold text-ink">{row.product?.name ?? row.productId}</span>
                <span className="text-muted">Cost {money(row.oldPriceUsd)} → <strong className="text-ink">{money(row.newPriceUsd)}</strong> ({Number(row.changePercent ?? 0).toFixed(2)}%)</span>
                <span className="text-muted">Customer price {money(row.product?.basePriceUsd)}</span>
                <span className="font-mono text-[10px] text-muted">{formatDateTime(row.createdAt)}</span>
              </div>
            ))}
          </div>
        )}
      </section>
    </div>
  );
}
