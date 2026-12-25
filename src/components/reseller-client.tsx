'use client';

import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useState } from 'react';
import { CheckCircle2, KeyRound, Loader2, LogIn, Plus, ShieldCheck, Trash2 } from 'lucide-react';
import { Button } from '@/components/ui';
import { CopyField } from '@/components/service-actions';
import { Badge } from '@/components/ui';
import { cn } from '@/lib/utils';

/* ------------------------------- Apply form ------------------------------- */

export function ResellerApplyForm({ signedIn, emailVerified }: { signedIn: boolean; emailVerified: boolean }) {
  const router = useRouter();
  const [form, setForm] = useState({ companyName: '', website: '', notes: '' });
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [done, setDone] = useState(false);

  if (!signedIn) {
    return (
      <div className="rounded-2xl border border-line bg-card p-5 sm:p-6">
        <h2 className="font-display text-base font-bold text-ink">Sign in to apply</h2>
        <p className="mt-1.5 text-xs leading-relaxed text-muted">Reseller applications are linked to your RainyCart account. Sign in or create a free account, verify your email, then submit your application here.</p>
        <div className="mt-4 flex flex-wrap gap-2">
          <Link href="/register?next=/reseller" className="inline-flex h-10 items-center gap-2 rounded-xl bg-brand px-4 text-sm font-bold text-brand-ink transition hover:bg-brand-strong">Create account</Link>
          <Link href="/login?next=/reseller" className="inline-flex h-10 items-center gap-2 rounded-xl border border-line bg-elevated/50 px-4 text-sm font-bold text-ink transition hover:border-brand/40"><LogIn className="h-4 w-4" /> Sign in</Link>
        </div>
      </div>
    );
  }

  if (done) {
    return (
      <div className="rounded-2xl border border-brand/30 bg-brand-soft/40 p-5 sm:p-6">
        <h2 className="flex items-center gap-2 font-display text-base font-bold text-ink"><CheckCircle2 className="h-5 w-5 text-brand" /> Application received</h2>
        <p className="mt-2 text-sm leading-relaxed text-muted">Our team will review your reseller application and notify you when it is approved. You can track the status on this page.</p>
        <Button type="button" size="md" variant="secondary" className="mt-4" onClick={() => router.refresh()}>Refresh status</Button>
      </div>
    );
  }

  if (!emailVerified) {
    return (
      <div className="rounded-2xl border border-warning/30 bg-warning/10 p-5 text-sm text-warning sm:p-6">
        <h2 className="font-display text-base font-bold">Verify your email first</h2>
        <p className="mt-1.5 text-xs leading-relaxed">Verify your email address from <Link href="/dashboard/profile" className="font-bold underline">Dashboard → Profile</Link>, then come back to apply. This keeps reseller accounts and payouts secure.</p>
      </div>
    );
  }

  const submit = async (event: React.FormEvent) => {
    event.preventDefault();
    setBusy(true);
    setError(null);
    try {
      const response = await fetch('/api/reseller/apply', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ companyName: form.companyName, website: form.website || null, notes: form.notes || null }) });
      const body = await response.json().catch(() => null);
      if (!response.ok || !body?.ok) throw new Error(body?.error || 'Could not submit the application.');
      setDone(true);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not submit the application.');
    } finally {
      setBusy(false);
    }
  };

  return (
    <form onSubmit={(event) => void submit(event)} className="rounded-2xl border border-line bg-card p-5 shadow-soft sm:p-6">
      <h2 className="font-display text-base font-bold text-ink">Apply to become a reseller</h2>
      <p className="mt-1 text-xs leading-relaxed text-muted">Tell us about your brand. Approved resellers receive wholesale pricing, a reseller wallet, API keys and a dedicated dashboard.</p>
      <div className="mt-4 space-y-3">
        <div><label className="mb-1 block text-xs font-bold text-ink" htmlFor="r-company">Company or brand name *</label><input id="r-company" className="input-base" value={form.companyName} onChange={(event) => setForm({ ...form, companyName: event.target.value })} required minLength={2} maxLength={100} placeholder="Nova Hosting" /></div>
        <div><label className="mb-1 block text-xs font-bold text-ink" htmlFor="r-site">Website (optional)</label><input id="r-site" className="input-base" value={form.website} onChange={(event) => setForm({ ...form, website: event.target.value })} maxLength={200} placeholder="https://novahosting.example" /></div>
        <div><label className="mb-1 block text-xs font-bold text-ink" htmlFor="r-notes">Tell us about your business (optional)</label><textarea id="r-notes" className="input-base min-h-[90px] py-3" value={form.notes} onChange={(event) => setForm({ ...form, notes: event.target.value })} maxLength={1000} placeholder="Expected monthly volume, products you need, existing customer base…" /></div>
      </div>
      {error && <p className="mt-3 rounded-xl border border-danger/30 bg-danger/10 px-3.5 py-2.5 text-xs font-semibold text-danger" role="alert">{error}</p>}
      <Button type="submit" size="lg" className="mt-4" disabled={busy}>{busy ? <Loader2 className="h-4 w-4 animate-spin" /> : <ShieldCheck className="h-4 w-4" />} {busy ? 'Submitting…' : 'Submit application'}</Button>
    </form>
  );
}

/* ------------------------------ Keys manager ------------------------------ */

export interface ResellerKeyRow { id: string; label: string; keyPrefix: string; createdAt: string; lastUsedAt: string | null; requestCount: number }

export function ResellerKeysManager({ keys }: { keys: ResellerKeyRow[] }) {
  const router = useRouter();
  const [label, setLabel] = useState('');
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [newKey, setNewKey] = useState<{ key: string; label: string } | null>(null);

  const create = async (event: React.FormEvent) => {
    event.preventDefault();
    setBusy('create');
    setError(null);
    setNewKey(null);
    try {
      const response = await fetch('/api/reseller/keys', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ label: label.trim() }) });
      const body = await response.json().catch(() => null);
      if (!response.ok || !body?.ok) throw new Error(body?.error || 'Could not create the API key.');
      setNewKey({ key: body.data.key, label: body.data.record.label });
      setLabel('');
      router.refresh();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not create the API key.');
    } finally {
      setBusy(null);
    }
  };

  const revoke = async (key: ResellerKeyRow) => {
    if (!window.confirm(`Revoke API key "${key.label}"? Any integration using it will stop working immediately.`)) return;
    setBusy(key.id);
    setError(null);
    try {
      const response = await fetch('/api/reseller/keys', { method: 'DELETE', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ id: key.id }) });
      const body = await response.json().catch(() => null);
      if (!response.ok || !body?.ok) throw new Error(body?.error || 'Could not revoke the key.');
      router.refresh();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not revoke the key.');
    } finally {
      setBusy(null);
    }
  };

  return (
    <div className="card-base overflow-hidden">
      <div className="flex flex-wrap items-end justify-between gap-3 border-b border-line px-5 py-4 sm:px-6">
        <div><h2 className="flex items-center gap-2 font-display text-base font-bold text-ink"><KeyRound className="h-4 w-4 text-brand" /> API keys</h2><p className="mt-0.5 text-xs text-muted">Keys authenticate requests with the <span className="font-mono">X-API-Key</span> header. Only a hash is stored, so a new key is shown once at creation.</p></div>
        <form onSubmit={(event) => void create(event)} className="flex w-full gap-2 sm:w-auto">
          <input className="input-base h-10 min-w-0 flex-1 text-sm sm:w-52" value={label} onChange={(event) => setLabel(event.target.value)} placeholder="Key label (e.g. production)" required minLength={2} maxLength={60} aria-label="New API key label" />
          <Button type="submit" size="md" disabled={busy !== null}>{busy === 'create' ? <Loader2 className="h-4 w-4 animate-spin" /> : <Plus className="h-4 w-4" />} Create key</Button>
        </form>
      </div>
      {newKey && (
        <div className="mx-4 mt-4 rounded-2xl border border-brand/35 bg-brand-soft/50 p-4 sm:mx-6">
          <p className="flex items-center gap-2 text-sm font-bold text-ink"><CheckCircle2 className="h-4 w-4 text-brand" /> New key created for “{newKey.label}”</p>
          <p className="mt-1 text-xs leading-relaxed text-muted">Copy this key now. It will not be shown again. Store it in a secrets manager, never in frontend code or public repositories.</p>
          <div className="mt-2.5 flex flex-wrap items-center gap-2"><code className="min-w-0 flex-1 break-all rounded-xl border border-brand/25 bg-card px-3.5 py-2.5 font-mono text-xs text-ink">{newKey.key}</code><CopyField value={newKey.key} label="API key" /></div>
        </div>
      )}
      {error && <p className="mx-4 mt-4 rounded-xl border border-danger/30 bg-danger/10 px-3.5 py-2.5 text-xs font-semibold text-danger sm:mx-6" role="alert">{error}</p>}
      <div className="mt-4 divide-y divide-line">
        {keys.length === 0 && <div className="px-5 py-8 text-center text-sm text-muted sm:px-6">No active API keys yet. Create one above to start using the Reseller API.</div>}
        {keys.map((key) => (
          <div key={key.id} className="flex flex-wrap items-center gap-3 px-5 py-3.5 sm:px-6">
            <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl border border-line bg-elevated text-brand"><KeyRound className="h-4 w-4" /></span>
            <div className="min-w-0 flex-1">
              <p className="flex flex-wrap items-center gap-2 text-xs font-bold text-ink">{key.label} <Badge variant="outline" className="font-mono">{key.keyPrefix}…</Badge></p>
              <p className="mt-1 text-[10px] text-muted">Created {new Date(key.createdAt).toLocaleDateString('en-GB')} · {key.requestCount} request{key.requestCount === 1 ? '' : 's'}{key.lastUsedAt ? ` · last used ${new Date(key.lastUsedAt).toLocaleString('en-GB')}` : ' · never used'}</p>
            </div>
            <Button type="button" size="sm" variant="danger" onClick={() => void revoke(key)} disabled={busy !== null}>{busy === key.id ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Trash2 className="h-3.5 w-3.5" />} Revoke</Button>
          </div>
        ))}
      </div>
      <p className={cn('border-t border-line px-5 py-3 text-[11px] leading-relaxed text-muted sm:px-6')}>Revoked keys stop working immediately. Requests are limited per key to your reseller rate limit and logged for support and billing.</p>
    </div>
  );
}
