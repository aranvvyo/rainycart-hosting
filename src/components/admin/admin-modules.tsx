'use client';

import { useCallback, useEffect, useState } from 'react';
import { Bitcoin, CircleDollarSign, CreditCard, KeyRound, Plug, Plus, RefreshCw, Save, Server, Trash2, Wrench } from 'lucide-react';
import { Badge, Button, Skeleton } from '@/components/ui';
import { adminApi, ActionButton, Feedback, useAdminAction } from '@/components/admin/admin-kit';
import { CURRENCIES, CURRENCY_CODES, type CurrencyCode } from '@/lib/constants';
import { formatDateTime, formatMoney } from '@/lib/format';

/* -------------------------------- Suppliers ------------------------------- */

interface SupplierRow { id: string; name: string; slug: string; driver: string; baseUrl: string | null; notes: string | null; isActive: boolean; autoProvision: boolean; lastTestedAt: string | null; lastStatus: string | null; lastError: string | null; priority?: number; fallbackSupplierId?: string | null; responseTimeMs?: number | null; successCount?: number; errorCount?: number; hasCredentials?: boolean }
const emptySupplier = { name: '', slug: '', driver: 'MANUAL', baseUrl: '', apiKey: '', apiSecret: '', notes: '', isActive: false, autoProvision: false, priority: '100', fallbackSupplierId: '' };

function SupplierForm({ initial, onSubmit, busy, submitLabel, suppliers }: { initial: typeof emptySupplier; onSubmit: (data: typeof emptySupplier) => Promise<void>; busy: boolean; submitLabel: string; suppliers?: SupplierRow[] }) {
  const [form, setForm] = useState(initial);
  return (
    <form onSubmit={(event) => { event.preventDefault(); void onSubmit(form); }} className="grid gap-3 sm:grid-cols-2">
      <div><label className="mb-1 block text-[11px] font-bold text-ink">Name *</label><input className="input-base h-9 text-xs" value={form.name} onChange={(event) => setForm({ ...form, name: event.target.value })} required placeholder="Datalix" /></div>
      <div><label className="mb-1 block text-[11px] font-bold text-ink">Slug *</label><input className="input-base h-9 font-mono text-xs" value={form.slug} onChange={(event) => setForm({ ...form, slug: event.target.value.toLowerCase().replace(/[^a-z0-9-]/g, '-') })} required placeholder="datalix" /></div>
      <div><label className="mb-1 block text-[11px] font-bold text-ink">Driver</label><select className="input-base h-9 text-xs" value={form.driver} onChange={(event) => setForm({ ...form, driver: event.target.value })}><option value="MANUAL">Manual (no API calls)</option><option value="DATALIX">Datalix (API not verified — orders stay manual)</option><option value="CUSTOM">Custom (unverified)</option></select></div>
      <div><label className="mb-1 block text-[11px] font-bold text-ink">Base URL</label><input className="input-base h-9 text-xs" value={form.baseUrl} onChange={(event) => setForm({ ...form, baseUrl: event.target.value })} placeholder="https://provider.example" /></div>
      <div><label className="mb-1 block text-[11px] font-bold text-ink">API key {initial.apiKey ? '(leave blank to keep)' : ''}</label><input type="password" autoComplete="off" className="input-base h-9 font-mono text-xs" value={form.apiKey} onChange={(event) => setForm({ ...form, apiKey: event.target.value })} placeholder="Stored encrypted (AES-256-GCM)" /></div>
      <div><label className="mb-1 block text-[11px] font-bold text-ink">API secret {initial.apiSecret ? '(leave blank to keep)' : ''}</label><input type="password" autoComplete="off" className="input-base h-9 font-mono text-xs" value={form.apiSecret} onChange={(event) => setForm({ ...form, apiSecret: event.target.value })} placeholder="Stored encrypted" /></div>
      <div><label className="mb-1 block text-[11px] font-bold text-ink">Priority (lower runs first)</label><input type="number" min={1} max={10000} className="input-base h-9 text-xs" value={form.priority} onChange={(event) => setForm({ ...form, priority: event.target.value })} required /></div>
      <div><label className="mb-1 block text-[11px] font-bold text-ink">Fallback supplier</label><select className="input-base h-9 text-xs" value={form.fallbackSupplierId} onChange={(event) => setForm({ ...form, fallbackSupplierId: event.target.value })}><option value="">No fallback</option>{(suppliers ?? []).filter((row) => row.slug !== form.slug).map((row) => <option key={row.id} value={row.id}>{row.name}</option>)}</select></div>
      <div className="sm:col-span-2"><label className="mb-1 block text-[11px] font-bold text-ink">Notes</label><input className="input-base h-9 text-xs" value={form.notes} onChange={(event) => setForm({ ...form, notes: event.target.value })} placeholder="Contract, panel URL, support contact" /></div>
      <div className="flex flex-wrap items-center gap-5 sm:col-span-2">
        <label className="flex cursor-pointer items-center gap-2 text-xs font-bold text-ink"><input type="checkbox" checked={form.isActive} onChange={(event) => setForm({ ...form, isActive: event.target.checked })} className="h-4 w-4 accent-[#64E83D]" /> Enabled</label>
        <label className="flex cursor-pointer items-center gap-2 text-xs font-bold text-ink"><input type="checkbox" checked={form.autoProvision} onChange={(event) => setForm({ ...form, autoProvision: event.target.checked })} className="h-4 w-4 accent-[#64E83D]" /> Auto provisioning (needs a verified driver)</label>
      </div>
      <div className="sm:col-span-2"><Button type="submit" size="sm" disabled={busy}>{busy ? 'Saving…' : submitLabel}</Button></div>
    </form>
  );
}

export function SuppliersAdmin() {
  const { busy, feedback, run } = useAdminAction();
  const [rows, setRows] = useState<SupplierRow[] | null>(null);
  const [editing, setEditing] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const load = useCallback(async () => {
    try { setRows(await adminApi<SupplierRow[]>('suppliers', 'GET')); setError(null); } catch (err) { setError(err instanceof Error ? err.message : 'Could not load suppliers.'); }
  }, []);
  useEffect(() => { void load(); }, [load]);

  return (
    <div className="space-y-6">
      <div className="card-base p-5 sm:p-6">
        <h2 className="flex items-center gap-2 font-display text-base font-bold text-ink"><Plus className="h-4 w-4 text-brand" /> Add supplier</h2>
        <p className="mt-1 text-xs leading-relaxed text-muted">Supplier credentials are encrypted before storage and never returned to the browser. This build only implements verified API drivers: Datalix API documentation was not supplied, so its products stay on manual fulfilment. Do not paste keys for providers you have not verified.</p>
        <div className="mt-4"><SupplierForm initial={emptySupplier} suppliers={rows ?? []} busy={busy === 'create'} submitLabel={busy === 'create' ? 'Creating…' : 'Create supplier'} onSubmit={(data) => run('create', async () => { await adminApi('suppliers', 'POST', { ...data, priority: Number(data.priority || 100), fallbackSupplierId: data.fallbackSupplierId || null, apiKey: data.apiKey || null, apiSecret: data.apiSecret || null, baseUrl: data.baseUrl || null, notes: data.notes || null }); await load(); return 'Supplier created.'; })} /></div>
        <Feedback message={feedback} />
      </div>
      {error && <p className="rounded-xl border border-danger/30 bg-danger/10 px-4 py-3 text-xs font-semibold text-danger">{error}</p>}
      {!rows ? <Skeleton className="h-40 rounded-2xl" /> : rows.length === 0 ? <p className="text-sm text-muted">No suppliers yet.</p> : rows.map((supplier) => (
        <div key={supplier.id} className="card-base p-5 sm:p-6">
          <div className="flex flex-wrap items-start justify-between gap-3">
            <div>
              <div className="flex flex-wrap items-center gap-2"><h2 className="font-display text-base font-bold text-ink">{supplier.name}</h2><Badge variant={supplier.isActive ? 'success' : 'neutral'}>{supplier.isActive ? 'Enabled' : 'Disabled'}</Badge><Badge variant="outline">{supplier.driver}</Badge>{supplier.autoProvision && <Badge variant="warning">Auto-provision requested</Badge>}</div>
              <p className="mt-1 text-[11px] text-muted">Slug {supplier.slug}{supplier.baseUrl ? ` · ${supplier.baseUrl}` : ''}{supplier.notes ? ` · ${supplier.notes}` : ''}</p>
              <p className="mt-1 text-[11px] text-muted">Last test: {supplier.lastTestedAt ? formatDateTime(supplier.lastTestedAt) : 'never'} {supplier.lastStatus ? `· ${supplier.lastStatus}` : ''}{supplier.lastError ? ` · ${supplier.lastError}` : ''}</p>
              <p className="mt-1 text-[11px] text-muted">Priority {supplier.priority ?? 100}{supplier.fallbackSupplierId ? ` · fallback ${rows?.find((row) => row.id === supplier.fallbackSupplierId)?.name ?? 'configured'}` : ''} · {supplier.responseTimeMs !== null && supplier.responseTimeMs !== undefined ? `${supplier.responseTimeMs} ms` : 'no timing yet'} · {supplier.successCount ?? 0} success / {supplier.errorCount ?? 0} error</p>
            </div>
            <div className="flex flex-wrap gap-2">
              <ActionButton size="sm" variant="secondary" busy={busy === `test:${supplier.id}`} onClick={() => run(`test:${supplier.id}`, async () => { const result = await adminApi<{ message: string }>(`suppliers/${supplier.id}/test`, 'POST', {}); await load(); return result.message; })}><Wrench className="h-3.5 w-3.5" /> Test connection</ActionButton>
              <ActionButton size="sm" variant="secondary" busy={busy === `toggle:${supplier.id}`} onClick={() => run(`toggle:${supplier.id}`, async () => { await adminApi(`suppliers/${supplier.id}`, 'PATCH', { isActive: !supplier.isActive }); await load(); return supplier.isActive ? 'Supplier disabled.' : 'Supplier enabled.'; })}>{supplier.isActive ? 'Disable' : 'Enable'}</ActionButton>
              <Button type="button" size="sm" variant="ghost" onClick={() => setEditing(editing === supplier.id ? null : supplier.id)}>{editing === supplier.id ? 'Close editor' : 'Edit credentials'}</Button>
            </div>
          </div>
          {editing === supplier.id && (
            <div className="mt-4 border-t border-line pt-4">
              <SupplierForm suppliers={rows} initial={{ ...emptySupplier, name: supplier.name, slug: supplier.slug, driver: supplier.driver, baseUrl: supplier.baseUrl ?? '', notes: supplier.notes ?? '', isActive: supplier.isActive, autoProvision: supplier.autoProvision, priority: String(supplier.priority ?? 100), fallbackSupplierId: supplier.fallbackSupplierId ?? '' }} busy={busy === `edit:${supplier.id}`} submitLabel="Save supplier" onSubmit={(data) => run(`edit:${supplier.id}`, async () => {
                const payload: Record<string, unknown> = { name: data.name, slug: data.slug, driver: data.driver, baseUrl: data.baseUrl || null, notes: data.notes || null, isActive: data.isActive, autoProvision: data.autoProvision, priority: Number(data.priority || 100), fallbackSupplierId: data.fallbackSupplierId || null };
                if (data.apiKey || data.apiSecret) { payload.apiKey = data.apiKey || null; payload.apiSecret = data.apiSecret || null; }
                await adminApi(`suppliers/${supplier.id}`, 'PATCH', payload); await load(); setEditing(null); return 'Supplier saved.';
              })} />
            </div>
          )}
        </div>
      ))}
      <div className="rounded-2xl border border-line bg-card px-4 py-3.5 text-[11px] leading-relaxed text-muted shadow-soft">Supplier API calls are logged in API Logs. A supplier marked DATALIX or CUSTOM without verified endpoints is treated as manual: paid orders wait in “Awaiting manual setup” until an administrator activates the service with real server details.</div>
    </div>
  );
}

/* ------------------------------ Pterodactyl ------------------------------- */

interface PanelRow { id: string; name: string; baseUrl: string; isActive: boolean; hasClientKey: boolean; clientKeyNote: string | null; lastStatus: string | null; lastError: string | null; lastTestedAt: string | null; syncedAt: string | null; locationsJson: unknown; nodesJson: unknown; nestsJson: unknown; eggsJson: unknown; mappings?: number }

export function PterodactylAdmin() {
  const { busy, feedback, run } = useAdminAction();
  const [panels, setPanels] = useState<PanelRow[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [create, setCreate] = useState({ name: '', baseUrl: '', applicationKey: '', clientKey: '', clientKeyNote: '' });
  const [editing, setEditing] = useState<string | null>(null);
  const [editKeys, setEditKeys] = useState({ applicationKey: '', clientKey: '', clientKeyNote: '' });
  const load = useCallback(async () => { try { setPanels(await adminApi<PanelRow[]>('pterodactyl', 'GET')); setError(null); } catch (err) { setError(err instanceof Error ? err.message : 'Could not load panels.'); } }, []);
  useEffect(() => { void load(); }, [load]);
  const count = (value: unknown) => (Array.isArray(value) ? value.length : 0);

  return (
    <div className="space-y-6">
      <div className="card-base p-5 sm:p-6">
        <h2 className="flex items-center gap-2 font-display text-base font-bold text-ink"><Plus className="h-4 w-4 text-brand" /> Connect a Pterodactyl panel</h2>
        <p className="mt-1 text-xs leading-relaxed text-muted">The Application API key is required for provisioning and suspension. The optional Client API key enables live customer metrics, console, power actions, backups and startup variables. Keys are encrypted at rest and never sent to customers.</p>
        <form className="mt-4 grid gap-3 sm:grid-cols-2" onSubmit={(event) => { event.preventDefault(); void run('create', async () => { const result = await adminApi<{ id: string }>('pterodactyl', 'POST', { name: create.name, baseUrl: create.baseUrl, applicationKey: create.applicationKey, clientKey: create.clientKey || null, clientKeyNote: create.clientKeyNote || null }); setCreate({ name: '', baseUrl: '', applicationKey: '', clientKey: '', clientKeyNote: '' }); await load(); return `Panel created (${result.id.slice(0, 8)}). Run Test connection, then Sync.`; }); }}>
          <div><label className="mb-1 block text-[11px] font-bold text-ink">Panel name *</label><input className="input-base h-9 text-xs" value={create.name} onChange={(event) => setCreate({ ...create, name: event.target.value })} required placeholder="Mumbai Game Panel" /></div>
          <div><label className="mb-1 block text-[11px] font-bold text-ink">Panel URL *</label><input className="input-base h-9 text-xs" value={create.baseUrl} onChange={(event) => setCreate({ ...create, baseUrl: event.target.value })} required placeholder="https://panel.example.com" /></div>
          <div><label className="mb-1 block text-[11px] font-bold text-ink">Application API key *</label><input type="password" autoComplete="off" className="input-base h-9 font-mono text-xs" value={create.applicationKey} onChange={(event) => setCreate({ ...create, applicationKey: event.target.value })} required placeholder="ptla_..." /></div>
          <div><label className="mb-1 block text-[11px] font-bold text-ink">Client API key (optional)</label><input type="password" autoComplete="off" className="input-base h-9 font-mono text-xs" value={create.clientKey} onChange={(event) => setCreate({ ...create, clientKey: event.target.value })} placeholder="ptlc_... — enables customer console & metrics" /></div>
          <div className="sm:col-span-2"><label className="mb-1 block text-[11px] font-bold text-ink">Client key note</label><input className="input-base h-9 text-xs" value={create.clientKeyNote} onChange={(event) => setCreate({ ...create, clientKeyNote: event.target.value })} placeholder="Account/scope the Client key belongs to" /></div>
          <div className="sm:col-span-2"><Button type="submit" size="sm" disabled={busy !== null}>{busy === 'create' ? 'Creating…' : 'Add panel'}</Button></div>
        </form>
        <Feedback message={feedback} />
      </div>
      {error && <p className="rounded-xl border border-danger/30 bg-danger/10 px-4 py-3 text-xs font-semibold text-danger">{error}</p>}
      {!panels ? <Skeleton className="h-40 rounded-2xl" /> : panels.length === 0 ? <div className="card-base px-5 py-8 text-center text-sm text-muted">No Pterodactyl panels connected yet. Add one above, test it and sync its locations, nodes, allocations and eggs.</div> : panels.map((panel) => (
        <div key={panel.id} className="card-base p-5 sm:p-6">
          <div className="flex flex-wrap items-start justify-between gap-3">
            <div>
              <div className="flex flex-wrap items-center gap-2"><h2 className="flex items-center gap-2 font-display text-base font-bold text-ink"><Plug className="h-4 w-4 text-brand" /> {panel.name}</h2><Badge variant={panel.isActive ? 'success' : 'neutral'}>{panel.isActive ? 'Active' : 'Inactive'}</Badge><Badge variant={panel.hasClientKey ? 'success' : 'warning'}>{panel.hasClientKey ? 'Client API key saved' : 'No Client API key'}</Badge>{panel.lastStatus && <Badge variant={panel.lastStatus.includes('FAIL') ? 'danger' : 'outline'}>{panel.lastStatus}</Badge>}</div>
              <p className="mt-1 break-all font-mono text-[11px] text-muted">{panel.baseUrl}{panel.clientKeyNote ? ` · ${panel.clientKeyNote}` : ''}</p>
              <p className="mt-1 text-[11px] text-muted">Last test: {panel.lastTestedAt ? formatDateTime(panel.lastTestedAt) : 'never'} · last sync: {panel.syncedAt ? formatDateTime(panel.syncedAt) : 'never'}</p>
              {panel.lastError && <p className="mt-1 max-w-2xl text-[11px] font-semibold text-warning">{panel.lastError}</p>}
            </div>
            <div className="flex flex-wrap gap-2">
              <ActionButton size="sm" variant="primary" busy={busy === `test:${panel.id}`} onClick={() => run(`test:${panel.id}`, async () => { const result = await adminApi<{ ok: boolean; application: boolean; client: boolean; message: string; clientMessage?: string }>(`pterodactyl/${panel.id}/test`, 'POST', {}); await load(); return `${result.message}${result.clientMessage ? ` Client API: ${result.clientMessage}` : ''}`; })}><Wrench className="h-3.5 w-3.5" /> Test connection</ActionButton>
              <ActionButton size="sm" variant="secondary" busy={busy === `sync:${panel.id}`} onClick={() => run(`sync:${panel.id}`, async () => { const result = await adminApi<{ locations: number; nodes: number; allocations: number; eggs: number }>(`pterodactyl/${panel.id}/sync`, 'POST', {}); await load(); return `Synced ${result.locations} locations, ${result.nodes} nodes, ${result.allocations} allocations, ${result.eggs} eggs.`; })}><RefreshCw className="h-3.5 w-3.5" /> Sync</ActionButton>
              <ActionButton size="sm" variant="secondary" busy={busy === `toggle:${panel.id}`} onClick={() => run(`toggle:${panel.id}`, async () => { await adminApi(`pterodactyl/${panel.id}`, 'PATCH', { isActive: !panel.isActive }); await load(); return panel.isActive ? 'Panel deactivated.' : 'Panel activated.'; })}>{panel.isActive ? 'Deactivate' : 'Activate'}</ActionButton>
              <Button type="button" size="sm" variant="ghost" onClick={() => { setEditing(editing === panel.id ? null : panel.id); setEditKeys({ applicationKey: '', clientKey: '', clientKeyNote: panel.clientKeyNote ?? '' }); }}>{editing === panel.id ? 'Close' : 'Update keys'}</Button>
              <ActionButton size="sm" variant="danger" busy={busy === `del:${panel.id}`} confirmText="Delete this panel? This only works when no provisioned servers are mapped to it." onClick={() => run(`del:${panel.id}`, async () => { await adminApi(`pterodactyl/${panel.id}`, 'DELETE'); await load(); return 'Panel deleted.'; })}><Trash2 className="h-3.5 w-3.5" /> Delete</ActionButton>
            </div>
          </div>
          <div className="mt-4 grid grid-cols-2 gap-2.5 sm:grid-cols-4">
            {[['Locations', count(panel.locationsJson)], ['Nodes', count(panel.nodesJson)], ['Nests', count(panel.nestsJson)], ['Eggs', count(panel.eggsJson)]].map(([label, value]) => (
              <div key={label as string} className="rounded-xl border border-line bg-elevated/40 px-3 py-2.5"><p className="text-[9px] font-bold uppercase tracking-wider text-muted">{label}</p><p className="mt-0.5 text-lg font-extrabold tracking-tight text-ink">{value}</p></div>
            ))}
          </div>
          {!panel.hasClientKey && <p className="mt-3 rounded-xl border border-warning/30 bg-warning/10 px-3.5 py-2.5 text-[11px] leading-relaxed text-warning">Customer power controls, console, metrics and backups stay disabled for servers on this panel until a Client API key is saved. Servers still provision through the Application API.</p>}
          {editing === panel.id && (
            <form className="mt-4 grid gap-3 border-t border-line pt-4 sm:grid-cols-3 sm:items-end" onSubmit={(event) => { event.preventDefault(); void run(`edit:${panel.id}`, async () => { const payload: Record<string, unknown> = {}; if (editKeys.applicationKey) payload.applicationKey = editKeys.applicationKey; if (editKeys.clientKey) payload.clientKey = editKeys.clientKey; payload.clientKeyNote = editKeys.clientKeyNote || null; await adminApi(`pterodactyl/${panel.id}`, 'PATCH', payload); setEditing(null); await load(); return 'Panel keys updated.'; }); }}>
              <div><label className="mb-1 block text-[11px] font-bold text-ink">New Application key (blank keeps current)</label><input type="password" autoComplete="off" className="input-base h-9 font-mono text-xs" value={editKeys.applicationKey} onChange={(event) => setEditKeys({ ...editKeys, applicationKey: event.target.value })} /></div>
              <div><label className="mb-1 block text-[11px] font-bold text-ink">New Client key (blank keeps current)</label><input type="password" autoComplete="off" className="input-base h-9 font-mono text-xs" value={editKeys.clientKey} onChange={(event) => setEditKeys({ ...editKeys, clientKey: event.target.value })} /></div>
              <div><label className="mb-1 block text-[11px] font-bold text-ink">Client key note</label><div className="flex gap-2"><input className="input-base h-9 text-xs" value={editKeys.clientKeyNote} onChange={(event) => setEditKeys({ ...editKeys, clientKeyNote: event.target.value })} /><Button type="submit" size="sm" disabled={busy !== null}><Save className="h-3.5 w-3.5" /> Save</Button></div></div>
            </form>
          )}
        </div>
      ))}
    </div>
  );
}

/* -------------------------------- Gateways -------------------------------- */

export function GatewaysAdmin({ mode = 'all' }: { mode?: 'all' | 'famgateway' | 'nowpayments' }) {
  const { busy, feedback, run } = useAdminAction();
  const [status, setStatus] = useState<{ famgateway: { enabled: boolean; configured: boolean }; nowpayments: { enabled: boolean; configured: boolean; ipnConfigured: boolean } } | null>(null);
  const [fam, setFam] = useState({ enabled: false, apiKey: '' });
  const [now, setNow] = useState({ enabled: false, apiKey: '', ipnSecret: '' });
  const load = useCallback(async () => {
    const data = await adminApi<{ famgateway: { enabled: boolean; configured: boolean }; nowpayments: { enabled: boolean; configured: boolean; ipnConfigured: boolean } }>('gateways', 'GET');
    setStatus(data);
    setFam((current) => ({ ...current, enabled: data.famgateway.enabled }));
    setNow((current) => ({ ...current, enabled: data.nowpayments.enabled }));
  }, []);
  useEffect(() => { void load().catch(() => null); }, [load]);

  return (
    <div className="space-y-6">
      {(mode === 'all' || mode === 'famgateway') && (
        <div className="card-base p-5 sm:p-6">
          <div className="flex flex-wrap items-center justify-between gap-2"><h2 className="flex items-center gap-2 font-display text-base font-bold text-ink"><CreditCard className="h-4 w-4 text-brand" /> FamGateway · INR UPI</h2><div className="flex gap-2"><Badge variant={status?.famgateway.configured ? 'success' : 'warning'}>{status?.famgateway.configured ? 'API key saved' : 'No API key'}</Badge><Badge variant={fam.enabled ? 'success' : 'neutral'}>{fam.enabled ? 'Enabled' : 'Disabled'}</Badge></div></div>
          <p className="mt-2 text-xs leading-relaxed text-muted">FamGateway creates UPI payment orders and settles in INR. The server creates the order against <span className="font-mono">/api/create-order.php</span>, polls <span className="font-mono">/api/verify-order.php</span> and verifies signed webhooks before settlement. Webhook URL: <span className="break-all font-mono text-ink">{(typeof window !== 'undefined' ? window.location.origin : '')}/api/webhooks/famgateway</span>.</p>
          <form className="mt-4 grid gap-3 sm:grid-cols-[1fr_auto] sm:items-end" onSubmit={(event) => { event.preventDefault(); void run('fam', async () => { await adminApi('gateways/famgateway', 'PATCH', { enabled: fam.enabled, ...(fam.apiKey ? { apiKey: fam.apiKey } : {}) }); setFam({ enabled: fam.enabled, apiKey: '' }); await load(); return 'FamGateway settings saved.'; }); }}>
            <div><label className="mb-1 block text-[11px] font-bold text-ink" htmlFor="fam-key">API key {status?.famgateway.configured ? '(saved — leave blank to keep)' : ''}</label><input id="fam-key" type="password" autoComplete="off" className="input-base h-10 font-mono text-xs" value={fam.apiKey} onChange={(event) => setFam({ ...fam, apiKey: event.target.value })} placeholder="FamGateway API key from famgateway.in/api-keys.php" /></div>
            <Button type="submit" size="md" disabled={busy !== null}><Save className="h-4 w-4" /> {busy === 'fam' ? 'Saving…' : 'Save FamGateway'}</Button>
            <label className="flex cursor-pointer items-center gap-2 text-xs font-bold text-ink sm:col-span-2"><input type="checkbox" checked={fam.enabled} onChange={(event) => setFam({ ...fam, enabled: event.target.checked })} className="h-4 w-4 accent-[#64E83D]" /> Enable FamGateway at checkout and wallet top-up</label>
          </form>
          <p className="mt-3 text-[11px] leading-relaxed text-muted">Settlement rule: FamGateway always settles INR, converted from the order&apos;s USD base total at the current effective INR rate. Orders keep their selected display currency. Disabled until both the switch is on and a key is saved.</p>
        </div>
      )}
      {(mode === 'all' || mode === 'nowpayments') && (
        <div className="card-base p-5 sm:p-6">
          <div className="flex flex-wrap items-center justify-between gap-2"><h2 className="flex items-center gap-2 font-display text-base font-bold text-ink"><Bitcoin className="h-4 w-4 text-brand" /> Cryptocurrency · NOWPayments</h2><div className="flex gap-2"><Badge variant={status?.nowpayments.configured ? 'success' : 'warning'}>{status?.nowpayments.configured ? 'API + IPN secret saved' : 'Not fully configured'}</Badge><Badge variant={now.enabled ? 'success' : 'neutral'}>{now.enabled ? 'Enabled' : 'Disabled'}</Badge></div></div>
          <p className="mt-2 text-xs leading-relaxed text-muted">NOWPayments hosted invoices settle in USD. The IPN webhook signature is verified as HMAC-SHA512 over the key-sorted compact JSON body. Only a <span className="font-mono">finished</span> status settles an order; underpayments are marked UNDERPAID and overpayments settle normally. IPN URL: <span className="break-all font-mono text-ink">{(typeof window !== 'undefined' ? window.location.origin : '')}/api/webhooks/nowpayments</span>.</p>
          <form className="mt-4 grid gap-3 sm:grid-cols-2" onSubmit={(event) => { event.preventDefault(); void run('now', async () => { await adminApi('gateways/nowpayments', 'PATCH', { enabled: now.enabled, ...(now.apiKey ? { apiKey: now.apiKey } : {}), ...(now.ipnSecret ? { ipnSecret: now.ipnSecret } : {}) }); setNow({ enabled: now.enabled, apiKey: '', ipnSecret: '' }); await load(); return 'NOWPayments settings saved.'; }); }}>
            <div><label className="mb-1 block text-[11px] font-bold text-ink" htmlFor="now-key">API key {status?.nowpayments.configured ? '(leave blank to keep)' : ''}</label><input id="now-key" type="password" autoComplete="off" className="input-base h-10 font-mono text-xs" value={now.apiKey} onChange={(event) => setNow({ ...now, apiKey: event.target.value })} placeholder="x-api-key from NOWPayments" /></div>
            <div><label className="mb-1 block text-[11px] font-bold text-ink" htmlFor="now-ipn">IPN secret {status?.nowpayments.ipnConfigured ? '(leave blank to keep)' : ''}</label><input id="now-ipn" type="password" autoComplete="off" className="input-base h-10 font-mono text-xs" value={now.ipnSecret} onChange={(event) => setNow({ ...now, ipnSecret: event.target.value })} placeholder="IPN secret configured in NOWPayments" /></div>
            <label className="flex cursor-pointer items-center gap-2 text-xs font-bold text-ink sm:col-span-2"><input type="checkbox" checked={now.enabled} onChange={(event) => setNow({ ...now, enabled: event.target.checked })} className="h-4 w-4 accent-[#64E83D]" /> Enable cryptocurrency payments at checkout and wallet top-up</label>
            <div className="sm:col-span-2"><Button type="submit" size="md" disabled={busy !== null}><Save className="h-4 w-4" /> {busy === 'now' ? 'Saving…' : 'Save NOWPayments'}</Button></div>
          </form>
          <p className="mt-3 text-[11px] leading-relaxed text-muted">Wallet top-ups and non-USD orders are settled at the USD value fixed when the invoice is created. Crypto transaction hashes from verified IPN callbacks are stored on the payment record.</p>
        </div>
      )}
      <div className="rounded-2xl border border-line bg-card px-4 py-3.5 text-[11px] leading-relaxed text-muted shadow-soft"><KeyRound className="mr-1.5 inline h-3.5 w-3.5 text-brand" /> API keys and IPN secrets are encrypted with AES-256-GCM using the server ENCRYPTION_KEY. They are never included in API responses, page HTML or frontend code. This admin panel shows only whether each secret is saved.</div>
      <Feedback message={feedback} />
    </div>
  );
}

/* -------------------------------- Currency -------------------------------- */

interface RateRow { currency: string; rateFromUsd: number; source: string; manualOverride: boolean; marginPercent: number | null; providerUpdatedAt: string | null; fetchedAt: string }
interface CurrencyResponse { rates: RateRow[]; settings: { marginPercent: number; autoSync: boolean; lastSyncedAt: string | null; lastSyncError: string | null }; effective: { rates: Record<string, number> } }

export function CurrencyAdmin() {
  const { busy, feedback, run } = useAdminAction();
  const [data, setData] = useState<CurrencyResponse | null>(null);
  const [margin, setMargin] = useState('2');
  const [autoSync, setAutoSync] = useState(true);
  const [overrides, setOverrides] = useState<Record<string, { rate: string; manual: boolean; margin: string }>>({});
  const load = useCallback(async () => {
    const result = await adminApi<CurrencyResponse>('currency', 'GET');
    setData(result);
    setMargin(String(result.settings.marginPercent));
    setAutoSync(result.settings.autoSync);
    setOverrides(Object.fromEntries(result.rates.map((row) => [row.currency, { rate: String(row.rateFromUsd), manual: row.manualOverride, margin: row.marginPercent === null ? '' : String(row.marginPercent) }])));
  }, []);
  useEffect(() => { void load().catch(() => null); }, [load]);

  return (
    <div className="space-y-6">
      <div className="card-base p-5 sm:p-6">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div><h2 className="flex items-center gap-2 font-display text-base font-bold text-ink"><CircleDollarSign className="h-4 w-4 text-brand" /> Exchange-rate engine</h2><p className="mt-1 max-w-2xl text-xs leading-relaxed text-muted">Automatic rates come from open.er-api.com (USD base), cached for 12 hours. A margin percent is applied to automatic rates. Manual overrides are used exactly as entered and are never overwritten by provider syncs. Every order stores the effective rate it was quoted at.</p></div>
          <ActionButton size="md" variant="primary" busy={busy === 'sync'} onClick={() => run('sync', async () => { const result = await adminApi<{ synced: boolean }>('currency/sync', 'POST', {}); await load(); return result.synced ? 'Exchange rates synced from the provider.' : 'Sync finished with no changes.'; })}><RefreshCw className="h-4 w-4" /> Sync rates now</ActionButton>
        </div>
        <p className="mt-3 text-[11px] text-muted">Last successful provider sync: {data?.settings.lastSyncedAt ? formatDateTime(data.settings.lastSyncedAt) : 'never'}{data?.settings.lastSyncError ? ` · Last error: ${data.settings.lastSyncError}` : ''}</p>
        <form className="mt-4 flex flex-wrap items-end gap-3 border-t border-line pt-4" onSubmit={(event) => { event.preventDefault(); void run('settings', async () => { await adminApi('currency/settings', 'PATCH', { marginPercent: Number(margin), autoSync }); await load(); return 'Currency settings saved. New quotes use the updated margin immediately.'; }); }}>
          <div><label className="mb-1 block text-[11px] font-bold text-ink" htmlFor="margin">Default margin %</label><input id="margin" type="number" min={0} max={100} step="0.1" className="input-base h-10 w-32 text-sm" value={margin} onChange={(event) => setMargin(event.target.value)} required /></div>
          <label className="flex h-10 cursor-pointer items-center gap-2 text-xs font-bold text-ink"><input type="checkbox" checked={autoSync} onChange={(event) => setAutoSync(event.target.checked)} className="h-4 w-4 accent-[#64E83D]" /> Automatic provider sync</label>
          <Button type="submit" size="md" variant="secondary" disabled={busy !== null}><Save className="h-4 w-4" /> {busy === 'settings' ? 'Saving…' : 'Save engine settings'}</Button>
        </form>
        <Feedback message={feedback} />
      </div>

      {!data ? <Skeleton className="h-64 rounded-2xl" /> : (
        <div className="grid gap-4 lg:grid-cols-2">
          {CURRENCY_CODES.map((code) => {
            const row = data.rates.find((item) => item.currency === code);
            const state = overrides[code] ?? { rate: row ? String(row.rateFromUsd) : '1', manual: row?.manualOverride ?? false, margin: row?.marginPercent === null || row?.marginPercent === undefined ? '' : String(row.marginPercent) };
            const effective = data.effective.rates[code] ?? 1;
            const isUsd = code === 'USD';
            return (
              <div key={code} className="card-base p-5">
                <div className="flex flex-wrap items-center justify-between gap-2"><h3 className="font-display text-base font-bold text-ink">{code} <span className="font-sans text-xs font-normal text-muted">{CURRENCIES[code as CurrencyCode].name} · {CURRENCIES[code as CurrencyCode].symbol}</span></h3><div className="flex gap-2"><Badge variant={state.manual ? 'warning' : 'outline'}>{state.manual ? 'Manual override' : 'Automatic + margin'}</Badge>{row?.source && <Badge variant="neutral">{row.source}</Badge>}</div></div>
                <div className="mt-3 grid grid-cols-2 gap-2 text-xs">
                  <div className="rounded-lg border border-line bg-elevated/40 px-3 py-2"><p className="text-[9px] font-bold uppercase tracking-wider text-muted">Provider rate</p><p className="mt-0.5 font-mono font-bold text-ink">1 USD = {row ? Number(row.rateFromUsd).toFixed(4) : '—'} {code}</p></div>
                  <div className="rounded-lg border border-brand/25 bg-brand-soft/40 px-3 py-2"><p className="text-[9px] font-bold uppercase tracking-wider text-muted">Effective display rate</p><p className="mt-0.5 font-mono font-bold text-brand">1 USD = {effective.toFixed(4)} {code}</p></div>
                </div>
                {!isUsd && (
                  <form className="mt-3 grid gap-2 sm:grid-cols-[1fr_100px_auto] sm:items-end" onSubmit={(event) => { event.preventDefault(); void run(`rate:${code}`, async () => { await adminApi(`currency/rates/${code}`, 'PATCH', { rateFromUsd: Number(state.rate), manualOverride: state.manual, marginPercent: state.margin === '' ? null : Number(state.margin) }); await load(); return `${code} rate saved.`; }); }}>
                    <div><label className="mb-1 block text-[10px] font-bold text-ink" htmlFor={`rate-${code}`}>Rate per USD</label><input id={`rate-${code}`} type="number" min={0.0001} step="0.0001" className="input-base h-9 font-mono text-xs" value={state.rate} onChange={(event) => setOverrides({ ...overrides, [code]: { ...state, rate: event.target.value } })} disabled={!state.manual} /></div>
                    <div><label className="mb-1 block text-[10px] font-bold text-ink" htmlFor={`margin-${code}`}>Margin %</label><input id={`margin-${code}`} type="number" min={0} max={100} step="0.1" className="input-base h-9 text-xs" value={state.margin} placeholder="default" onChange={(event) => setOverrides({ ...overrides, [code]: { ...state, margin: event.target.value } })} disabled={state.manual} /></div>
                    <div className="flex items-center gap-2"><label className="flex cursor-pointer items-center gap-1.5 text-[10px] font-bold text-ink"><input type="checkbox" checked={state.manual} onChange={(event) => setOverrides({ ...overrides, [code]: { ...state, manual: event.target.checked } })} className="h-3.5 w-3.5 accent-[#64E83D]" /> Manual</label><Button type="submit" size="sm" variant="secondary" disabled={busy !== null}><Save className="h-3.5 w-3.5" /> {busy === `rate:${code}` ? 'Saving…' : 'Save'}</Button></div>
                  </form>
                )}
                <p className="mt-2 text-[10px] text-muted">Fetched {row ? formatDateTime(row.fetchedAt) : '—'}. {isUsd ? 'Base currency; always 1.' : state.manual ? 'Customers are quoted at this manual rate exactly.' : 'Effective rate = provider rate × (1 + margin).'}</p>
              </div>
            );
          })}
        </div>
      )}
      <Feedback message={feedback} />
      <div className="rounded-2xl border border-line bg-card px-4 py-3.5 text-[11px] leading-relaxed text-muted shadow-soft">Example: with a 2% margin and a provider rate of 83.00 INR, the effective rate is 84.66 INR per USD. A $10 plan displays as {formatMoney(10 * 84.66, 'USD').replace('$', '₹').replace('84.66', '846.60')} (₹846.60). Actual quotes always use the live effective rate stored with the order.</div>
    </div>
  );
}

export { Server, formatMoney };
