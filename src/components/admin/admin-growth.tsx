'use client';

import { useCallback, useEffect, useState } from 'react';
import { Bell, Gift, Globe2, Plus, Save, Settings, Tag, Wallet } from 'lucide-react';
import { Badge, Button, Skeleton } from '@/components/ui';
import { adminApi, ActionButton, Feedback, useAdminAction } from '@/components/admin/admin-kit';
import { formatDate, formatMoney, formatDateTime, roundMoney } from '@/lib/format';

/* -------------------------------- Coupons --------------------------------- */

interface CouponRow { id: string; code: string; description: string | null; type: string; value: number; minOrderUsd: number; maxUses: number | null; usedCount: number; perUserLimit: number; startsAt: string | null; expiresAt: string | null; isActive: boolean; createdAt: string }
const emptyCoupon = { code: '', description: '', type: 'PERCENT', value: '10', minOrderUsd: '5', maxUses: '', perUserLimit: '1', expiresAt: '', isActive: true };

export function CouponsAdmin() {
  const { busy, feedback, run } = useAdminAction();
  const [rows, setRows] = useState<CouponRow[] | null>(null);
  const [form, setForm] = useState(emptyCoupon);
  const load = useCallback(async () => { setRows(await adminApi<CouponRow[]>('coupons', 'GET')); }, []);
  useEffect(() => { void load().catch(() => null); }, [load]);

  return (
    <div className="grid gap-6 xl:grid-cols-[0.85fr_1.15fr]">
      <div className="card-base p-5 sm:p-6">
        <h2 className="flex items-center gap-2 font-display text-base font-bold text-ink"><Plus className="h-4 w-4 text-brand" /> Create coupon</h2>
        <p className="mt-1 text-xs leading-relaxed text-muted">Coupons apply to new orders. Percentage discounts apply to the order subtotal; fixed discounts are in USD and converted to the order currency.</p>
        <form className="mt-4 space-y-3" onSubmit={(event) => { event.preventDefault(); void run('create', async () => {
          await adminApi('coupons', 'POST', { code: form.code.trim().toUpperCase(), description: form.description.trim() || null, type: form.type, value: Number(form.value), minOrderUsd: Number(form.minOrderUsd || 0), maxUses: form.maxUses ? Number(form.maxUses) : null, perUserLimit: Number(form.perUserLimit || 1), expiresAt: form.expiresAt || null, isActive: form.isActive });
          setForm(emptyCoupon); await load(); return 'Coupon created.';
        }); }}>
          <div className="grid gap-3 sm:grid-cols-2">
            <div><label className="mb-1 block text-[11px] font-bold text-ink" htmlFor="c-code">Code *</label><input id="c-code" className="input-base h-9 font-mono text-xs uppercase" value={form.code} onChange={(event) => setForm({ ...form, code: event.target.value.toUpperCase().replace(/[^A-Z0-9_-]/g, '') })} required minLength={3} maxLength={30} placeholder="WELCOME10" /></div>
            <div><label className="mb-1 block text-[11px] font-bold text-ink" htmlFor="c-type">Type</label><select id="c-type" className="input-base h-9 text-xs" value={form.type} onChange={(event) => setForm({ ...form, type: event.target.value })}><option value="PERCENT">Percentage off</option><option value="FIXED">Fixed USD off</option></select></div>
            <div><label className="mb-1 block text-[11px] font-bold text-ink" htmlFor="c-value">Value * {form.type === 'PERCENT' ? '(%)' : '(USD)'}</label><input id="c-value" type="number" min={0.01} step="0.01" max={form.type === 'PERCENT' ? 100 : undefined} className="input-base h-9 text-xs" value={form.value} onChange={(event) => setForm({ ...form, value: event.target.value })} required /></div>
            <div><label className="mb-1 block text-[11px] font-bold text-ink" htmlFor="c-min">Minimum order (USD)</label><input id="c-min" type="number" min={0} step="0.01" className="input-base h-9 text-xs" value={form.minOrderUsd} onChange={(event) => setForm({ ...form, minOrderUsd: event.target.value })} /></div>
            <div><label className="mb-1 block text-[11px] font-bold text-ink" htmlFor="c-max">Max uses (blank = unlimited)</label><input id="c-max" type="number" min={1} className="input-base h-9 text-xs" value={form.maxUses} onChange={(event) => setForm({ ...form, maxUses: event.target.value })} /></div>
            <div><label className="mb-1 block text-[11px] font-bold text-ink" htmlFor="c-per">Per-customer limit</label><input id="c-per" type="number" min={1} max={100} className="input-base h-9 text-xs" value={form.perUserLimit} onChange={(event) => setForm({ ...form, perUserLimit: event.target.value })} /></div>
            <div><label className="mb-1 block text-[11px] font-bold text-ink" htmlFor="c-exp">Expires at (optional)</label><input id="c-exp" type="datetime-local" className="input-base h-9 text-xs" value={form.expiresAt} onChange={(event) => setForm({ ...form, expiresAt: event.target.value })} /></div>
            <div className="sm:col-span-2"><label className="mb-1 block text-[11px] font-bold text-ink" htmlFor="c-desc">Description</label><input id="c-desc" className="input-base h-9 text-xs" value={form.description} onChange={(event) => setForm({ ...form, description: event.target.value })} maxLength={200} /></div>
          </div>
          <label className="flex cursor-pointer items-center gap-2 text-xs font-bold text-ink"><input type="checkbox" checked={form.isActive} onChange={(event) => setForm({ ...form, isActive: event.target.checked })} className="h-4 w-4 accent-[#64E83D]" /> Active immediately</label>
          <Button type="submit" size="md" disabled={busy !== null}><Plus className="h-4 w-4" /> {busy === 'create' ? 'Creating…' : 'Create coupon'}</Button>
        </form>
        <Feedback message={feedback} />
      </div>
      <div>
        {!rows ? <Skeleton className="h-64 rounded-2xl" /> : rows.length === 0 ? <div className="card-base px-5 py-10 text-center text-sm text-muted">No coupons yet. Create one to offer a promotion at checkout.</div> : (
          <div className="space-y-3">
            {rows.map((coupon) => {
              const expired = coupon.expiresAt ? new Date(coupon.expiresAt) < new Date() : false;
              const exhausted = coupon.maxUses !== null && coupon.usedCount >= coupon.maxUses;
              return (
                <div key={coupon.id} className="card-base flex flex-wrap items-center gap-3 p-4">
                  <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl border border-brand/20 bg-brand-soft text-brand"><Tag className="h-4 w-4" /></span>
                  <div className="min-w-0 flex-1">
                    <div className="flex flex-wrap items-center gap-2"><span className="font-mono text-sm font-bold text-ink">{coupon.code}</span><Badge variant={coupon.isActive && !expired && !exhausted ? 'success' : 'neutral'}>{!coupon.isActive ? 'Inactive' : expired ? 'Expired' : exhausted ? 'Used up' : 'Active'}</Badge><Badge variant="outline">{coupon.type === 'PERCENT' ? `${Number(coupon.value)}% off` : `$${Number(coupon.value)} off`}</Badge></div>
                    <p className="mt-1 text-[11px] text-muted">{coupon.description || 'No description'} · min order {formatMoney(Number(coupon.minOrderUsd), 'USD')} · used {coupon.usedCount}{coupon.maxUses !== null ? ` / ${coupon.maxUses}` : ''} · {coupon.perUserLimit} per customer{coupon.expiresAt ? ` · expires ${formatDateTime(coupon.expiresAt)}` : ''}</p>
                  </div>
                  <ActionButton size="sm" variant="secondary" busy={busy === `toggle:${coupon.id}`} onClick={() => run(`toggle:${coupon.id}`, async () => { await adminApi(`coupons/${coupon.id}`, 'PATCH', { isActive: !coupon.isActive }); await load(); return coupon.isActive ? 'Coupon deactivated.' : 'Coupon activated.'; })}>{coupon.isActive ? 'Deactivate' : 'Activate'}</ActionButton>
                </div>
              );
            })}
          </div>
        )}
      </div>
    </div>
  );
}

/* ------------------------------- Affiliates ------------------------------- */

interface AffiliateRow { id: string; referralCode: string; commissionPercent: number; balanceUsd: number; status: string; createdAt: string; approvedAt: string | null; user: { name: string; email: string }; _count: { referrals: number; commissions: number } }

export function AffiliatesAdmin() {
  const { busy, feedback, run } = useAdminAction();
  const [rows, setRows] = useState<AffiliateRow[] | null>(null);
  const [drafts, setDrafts] = useState<Record<string, { status: string; commissionPercent: string }>>({});
  const load = useCallback(async () => {
    const data = await adminApi<AffiliateRow[]>('affiliates', 'GET');
    setRows(data);
    setDrafts(Object.fromEntries(data.map((row) => [row.id, { status: row.status, commissionPercent: String(row.commissionPercent) }])));
  }, []);
  useEffect(() => { void load().catch(() => null); }, [load]);

  return (
    <div>
      <div className="mb-4 rounded-2xl border border-line bg-card px-4 py-3.5 text-[11px] leading-relaxed text-muted shadow-soft">Approve applications after review. Commission is credited to the affiliate&apos;s USD balance when a referred customer&apos;s order is settled; payout is arranged manually by billing. The demo customer&apos;s affiliate account is pre-approved for testing.</div>
      <Feedback message={feedback} />
      {!rows ? <Skeleton className="h-48 rounded-2xl" /> : rows.length === 0 ? <div className="card-base px-5 py-10 text-center text-sm text-muted">No affiliate accounts yet. Customers can apply from Dashboard → Affiliates.</div> : (
        <div className="mt-4 space-y-3">
          {rows.map((row) => {
            const draft = drafts[row.id] ?? { status: row.status, commissionPercent: String(row.commissionPercent) };
            return (
              <div key={row.id} className="card-base flex flex-wrap items-end gap-4 p-4 sm:p-5">
                <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl border border-brand/20 bg-brand-soft text-brand"><Gift className="h-4 w-4" /></span>
                <div className="min-w-[180px] flex-1">
                  <div className="flex flex-wrap items-center gap-2"><p className="text-sm font-bold text-ink">{row.user.name}</p><Badge variant={row.status === 'ACTIVE' ? 'success' : row.status === 'SUSPENDED' ? 'danger' : 'warning'}>{row.status}</Badge></div>
                  <p className="mt-0.5 text-[11px] text-muted">{row.user.email} · code <span className="font-mono font-bold text-ink">{row.referralCode}</span> · {row._count.referrals} referral{row._count.referrals === 1 ? '' : 's'} · {row._count.commissions} commission{row._count.commissions === 1 ? '' : 's'} · balance {formatMoney(Number(row.balanceUsd), 'USD')}</p>
                </div>
                <div><label className="mb-1 block text-[10px] font-bold text-ink" htmlFor={`aff-status-${row.id}`}>Status</label><select id={`aff-status-${row.id}`} className="input-base h-9 text-xs" value={draft.status} onChange={(event) => setDrafts({ ...drafts, [row.id]: { ...draft, status: event.target.value } })}>{['PENDING', 'ACTIVE', 'SUSPENDED'].map((value) => <option key={value} value={value}>{value}</option>)}</select></div>
                <div><label className="mb-1 block text-[10px] font-bold text-ink" htmlFor={`aff-pct-${row.id}`}>Commission %</label><input id={`aff-pct-${row.id}`} type="number" min={0} max={100} step="0.5" className="input-base h-9 w-24 text-xs" value={draft.commissionPercent} onChange={(event) => setDrafts({ ...drafts, [row.id]: { ...draft, commissionPercent: event.target.value } })} /></div>
                <ActionButton variant="primary" size="sm" busy={busy === row.id} onClick={() => run(row.id, async () => { await adminApi(`affiliates/${row.id}`, 'PATCH', { status: draft.status, commissionPercent: Number(draft.commissionPercent) }); await load(); return `${row.user.name}'s affiliate account updated.`; })}><Save className="h-3.5 w-3.5" /> Save</ActionButton>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}

/* -------------------------------- Resellers ------------------------------- */

interface ResellerRow { id: string; userId: string; companyName: string | null; website: string | null; status: string; wholesaleDiscountPercent: number; customMarginPercent: number | null; walletBalanceUsd: number; monthlyOrderLimit: number; rateLimitPerMinute: number; notes: string | null; createdAt: string; approvedAt: string | null; user: { name: string; email: string }; _count: { orders: number; services: number; apiKeys: number } }
const resellerDefaults = (row: ResellerRow) => ({ status: row.status, wholesale: String(row.wholesaleDiscountPercent), margin: row.customMarginPercent === null ? '' : String(row.customMarginPercent), orderLimit: String(row.monthlyOrderLimit), rateLimit: String(row.rateLimitPerMinute) });

export function ResellersAdmin() {
  const { busy, feedback, run } = useAdminAction();
  const [rows, setRows] = useState<ResellerRow[] | null>(null);
  const [drafts, setDrafts] = useState<Record<string, ReturnType<typeof resellerDefaults>>>({});
  const [walletDrafts, setWalletDrafts] = useState<Record<string, { amount: string; description: string }>>({});
  const load = useCallback(async () => {
    const data = await adminApi<ResellerRow[]>('resellers', 'GET');
    setRows(data);
    setDrafts(Object.fromEntries(data.map((row) => [row.id, resellerDefaults(row)])));
  }, []);
  useEffect(() => { void load().catch(() => null); }, [load]);

  return (
    <div>
      <div className="mb-4 rounded-2xl border border-line bg-card px-4 py-3.5 text-[11px] leading-relaxed text-muted shadow-soft">Reseller accounts are created on request. Approve an account to let it create API keys, order products at wholesale pricing and provision through the Reseller API. The reseller wallet is separate from the customer wallet and is debited when a reseller API order is placed; master supplier credentials are never shared.</div>
      <Feedback message={feedback} />
      {!rows ? <Skeleton className="h-48 rounded-2xl" /> : rows.length === 0 ? <div className="card-base px-5 py-10 text-center text-sm text-muted">No reseller accounts yet.</div> : (
        <div className="mt-4 space-y-4">
          {rows.map((row) => {
            const draft = drafts[row.id] ?? resellerDefaults(row);
            const walletDraft = walletDrafts[row.id] ?? { amount: '', description: '' };
            return (
              <div key={row.id} className="card-base p-5 sm:p-6">
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <div>
                    <div className="flex flex-wrap items-center gap-2"><h2 className="flex items-center gap-2 font-display text-base font-bold text-ink"><Globe2 className="h-4 w-4 text-brand" /> {row.companyName || row.user.name}</h2><Badge variant={row.status === 'ACTIVE' ? 'success' : row.status === 'SUSPENDED' || row.status === 'REJECTED' ? 'danger' : 'warning'}>{row.status}</Badge></div>
                    <p className="mt-1 text-[11px] text-muted">{row.user.name} · {row.user.email}{row.website ? ` · ${row.website}` : ''} · applied {formatDate(row.createdAt)}</p>
                    <p className="mt-1 text-[11px] text-muted">Reseller wallet <strong className="text-ink">{formatMoney(Number(row.walletBalanceUsd), 'USD')}</strong> · {row._count.apiKeys} API key{row._count.apiKeys === 1 ? '' : 's'} · {row._count.orders} order{row._count.orders === 1 ? '' : 's'} · {row._count.services} service{row._count.services === 1 ? '' : 's'}</p>
                  </div>
                  {row.status === 'PENDING' && <ActionButton variant="primary" size="sm" busy={busy === `approve:${row.id}`} onClick={() => run(`approve:${row.id}`, async () => { await adminApi(`resellers/${row.id}`, 'PATCH', { status: 'ACTIVE' }); await load(); return `${row.user.name} approved as a reseller.`; })}>Approve reseller</ActionButton>}
                </div>
                <div className="mt-4 grid gap-3 border-t border-line pt-4 sm:grid-cols-2 lg:grid-cols-6 lg:items-end">
                  <div><label className="mb-1 block text-[10px] font-bold text-ink">Status</label><select className="input-base h-9 text-xs" value={draft.status} onChange={(event) => setDrafts({ ...drafts, [row.id]: { ...draft, status: event.target.value } })}>{['PENDING', 'ACTIVE', 'SUSPENDED', 'REJECTED'].map((value) => <option key={value} value={value}>{value}</option>)}</select></div>
                  <div><label className="mb-1 block text-[10px] font-bold text-ink">Wholesale discount %</label><input type="number" min={0} max={90} step="0.5" className="input-base h-9 text-xs" value={draft.wholesale} onChange={(event) => setDrafts({ ...drafts, [row.id]: { ...draft, wholesale: event.target.value } })} /></div>
                  <div><label className="mb-1 block text-[10px] font-bold text-ink">Custom margin %</label><input type="number" min={0} max={500} step="0.5" className="input-base h-9 text-xs" value={draft.margin} placeholder="optional" onChange={(event) => setDrafts({ ...drafts, [row.id]: { ...draft, margin: event.target.value } })} /></div>
                  <div><label className="mb-1 block text-[10px] font-bold text-ink">Monthly order limit</label><input type="number" min={1} className="input-base h-9 text-xs" value={draft.orderLimit} onChange={(event) => setDrafts({ ...drafts, [row.id]: { ...draft, orderLimit: event.target.value } })} /></div>
                  <div><label className="mb-1 block text-[10px] font-bold text-ink">API rate limit / min</label><input type="number" min={5} className="input-base h-9 text-xs" value={draft.rateLimit} onChange={(event) => setDrafts({ ...drafts, [row.id]: { ...draft, rateLimit: event.target.value } })} /></div>
                  <ActionButton variant="primary" size="sm" busy={busy === `save:${row.id}`} onClick={() => run(`save:${row.id}`, async () => { await adminApi(`resellers/${row.id}`, 'PATCH', { status: draft.status, wholesaleDiscountPercent: Number(draft.wholesale), customMarginPercent: draft.margin === '' ? null : Number(draft.margin), monthlyOrderLimit: Number(draft.orderLimit), rateLimitPerMinute: Number(draft.rateLimit) }); await load(); return 'Reseller terms saved.'; })}><Save className="h-3.5 w-3.5" /> Save terms</ActionButton>
                </div>
                <form className="mt-4 grid gap-3 border-t border-line pt-4 sm:grid-cols-[140px_1fr_auto] sm:items-end" onSubmit={(event) => { event.preventDefault(); void run(`wallet:${row.id}`, async () => { const result = await adminApi<{ walletBalanceUsd: number }>(`resellers/${row.id}/wallet`, 'PATCH', { amountUsd: Number(walletDraft.amount), description: walletDraft.description.trim() }); setWalletDrafts({ ...walletDrafts, [row.id]: { amount: '', description: '' } }); await load(); return `Reseller wallet adjusted. New balance: ${formatMoney(result.walletBalanceUsd, 'USD')}.`; }); }}>
                  <div><label className="mb-1 block text-[10px] font-bold text-ink" htmlFor={`rw-amt-${row.id}`}>Wallet amount (USD)</label><input id={`rw-amt-${row.id}`} className="input-base h-9 text-xs" inputMode="decimal" value={walletDraft.amount} onChange={(event) => setWalletDrafts({ ...walletDrafts, [row.id]: { ...walletDraft, amount: event.target.value } })} placeholder="100 or -25" required /></div>
                  <div><label className="mb-1 block text-[10px] font-bold text-ink" htmlFor={`rw-desc-${row.id}`}>Reason</label><input id={`rw-desc-${row.id}`} className="input-base h-9 text-xs" value={walletDraft.description} onChange={(event) => setWalletDrafts({ ...walletDrafts, [row.id]: { ...walletDraft, description: event.target.value } })} placeholder="Deposit received via bank transfer" required minLength={3} /></div>
                  <Button type="submit" size="sm" variant="secondary" disabled={busy !== null}><Wallet className="h-3.5 w-3.5" /> {busy === `wallet:${row.id}` ? 'Applying…' : 'Adjust reseller wallet'}</Button>
                </form>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}

/* ------------------------------- Broadcast -------------------------------- */

export function BroadcastForm({ audienceCount }: { audienceCount: number }) {
  const { busy, feedback, run } = useAction();
  const [form, setForm] = useState({ title: '', body: '', link: '', audience: 'all' });
  return (
    <div className="card-base p-5 sm:p-6">
      <h2 className="flex items-center gap-2 font-display text-base font-bold text-ink"><Bell className="h-4 w-4 text-brand" /> Send a platform notification</h2>
      <p className="mt-1 text-xs leading-relaxed text-muted">Creates an in-app notification for every active user in the selected audience ({audienceCount} active users). Use it for maintenance notices, new products or important billing updates.</p>
      <form className="mt-4 space-y-3" onSubmit={(event) => { event.preventDefault(); void run('send', async () => { const result = await adminApi<{ sent: number }>('notifications/broadcast', 'POST', { title: form.title.trim(), body: form.body.trim(), link: form.link.trim() || null, audience: form.audience }); setForm({ title: '', body: '', link: '', audience: form.audience }); return `Notification sent to ${result.sent} user${result.sent === 1 ? '' : 's'}.`; }); }}>
        <div className="grid gap-3 sm:grid-cols-[1fr_200px]">
          <div><label className="mb-1 block text-[11px] font-bold text-ink" htmlFor="n-title">Title *</label><input id="n-title" className="input-base h-10 text-sm" value={form.title} onChange={(event) => setForm({ ...form, title: event.target.value })} required minLength={2} maxLength={120} placeholder="Scheduled maintenance in Mumbai" /></div>
          <div><label className="mb-1 block text-[11px] font-bold text-ink" htmlFor="n-audience">Audience</label><select id="n-audience" className="input-base h-10 text-sm" value={form.audience} onChange={(event) => setForm({ ...form, audience: event.target.value })}><option value="all">All active users</option><option value="customers">Customers only</option></select></div>
        </div>
        <div><label className="mb-1 block text-[11px] font-bold text-ink" htmlFor="n-body">Message *</label><textarea id="n-body" className="input-base min-h-[100px] py-3 text-sm" value={form.body} onChange={(event) => setForm({ ...form, body: event.target.value })} required minLength={2} maxLength={1000} placeholder="What should customers know?" /></div>
        <div><label className="mb-1 block text-[11px] font-bold text-ink" htmlFor="n-link">Link (optional)</label><input id="n-link" className="input-base h-10 text-sm" value={form.link} onChange={(event) => setForm({ ...form, link: event.target.value })} maxLength={300} placeholder="/dashboard/tickets or https://..." /></div>
        <Button type="submit" size="md" disabled={busy !== null}>{busy === 'send' ? 'Sending…' : 'Send notification'}</Button>
      </form>
      <Feedback message={feedback} />
    </div>
  );
}

function useAction() {
  return useAdminAction();
}

/* -------------------------------- Settings -------------------------------- */

export interface SettingsInitial { siteName: string; supportEmail: string; taxPercent: number; invoiceFooter: string; checkoutNotice: string; testimonials: { name: string; role?: string; quote: string; rating?: number }[]; walletTransfersEnabled: boolean; walletWithdrawalsEnabled: boolean; minWithdrawalUsd: number; autoRenewEnabled: boolean; graceDays: number }

export function SettingsAdmin({ initial }: { initial: SettingsInitial }) {
  const { busy, feedback, run } = useAction();
  const [form, setForm] = useState({ siteName: initial.siteName, supportEmail: initial.supportEmail, taxPercent: String(initial.taxPercent), invoiceFooter: initial.invoiceFooter, checkoutNotice: initial.checkoutNotice });
  const [wallet, setWallet] = useState({ transfers: initial.walletTransfersEnabled, withdrawals: initial.walletWithdrawalsEnabled, minWithdrawal: String(initial.minWithdrawalUsd), autoRenew: initial.autoRenewEnabled, graceDays: String(initial.graceDays) });
  const [testimonials, setTestimonials] = useState(initial.testimonials);

  return (
    <div className="space-y-6">
      <form className="card-base p-5 sm:p-6" onSubmit={(event) => { event.preventDefault(); void run('save', async () => { await adminApi('settings', 'PATCH', { siteName: form.siteName, supportEmail: form.supportEmail, taxPercent: Number(form.taxPercent), invoiceFooter: form.invoiceFooter || null, checkoutNotice: form.checkoutNotice || null }); return 'Store settings saved.'; }); }}>
        <h2 className="flex items-center gap-2 font-display text-base font-bold text-ink"><Settings className="h-4 w-4 text-brand" /> Store settings</h2>
        <div className="mt-4 grid gap-4 sm:grid-cols-2">
          <div><label className="mb-1.5 block text-xs font-bold text-ink" htmlFor="s-name">Store name</label><input id="s-name" className="input-base" value={form.siteName} onChange={(event) => setForm({ ...form, siteName: event.target.value })} required minLength={2} maxLength={80} /></div>
          <div><label className="mb-1.5 block text-xs font-bold text-ink" htmlFor="s-email">Support / billing email</label><input id="s-email" type="email" className="input-base" value={form.supportEmail} onChange={(event) => setForm({ ...form, supportEmail: event.target.value })} required /></div>
          <div><label className="mb-1.5 block text-xs font-bold text-ink" htmlFor="s-tax">Tax percent (%)</label><input id="s-tax" type="number" min={0} max={50} step="0.01" className="input-base" value={form.taxPercent} onChange={(event) => setForm({ ...form, taxPercent: event.target.value })} required /><p className="mt-1 text-[11px] text-muted">Applied to new orders at checkout and stored on each order/invoice. Set 0 to disable.</p></div>
          <div><label className="mb-1.5 block text-xs font-bold text-ink" htmlFor="s-footer">Invoice footer</label><input id="s-footer" className="input-base" value={form.invoiceFooter} onChange={(event) => setForm({ ...form, invoiceFooter: event.target.value })} maxLength={500} placeholder="Thank you for hosting with us." /></div>
          <div className="sm:col-span-2"><label className="mb-1.5 block text-xs font-bold text-ink" htmlFor="s-notice">Checkout notice</label><textarea id="s-notice" className="input-base min-h-[80px] py-3" value={form.checkoutNotice} onChange={(event) => setForm({ ...form, checkoutNotice: event.target.value })} maxLength={500} placeholder="Shown on the checkout page above the pay button." /></div>
        </div>
        <Button type="submit" size="md" className="mt-5" disabled={busy !== null}><Save className="h-4 w-4" /> {busy === 'save' ? 'Saving…' : 'Save store settings'}</Button>
        <Feedback message={feedback} />
      </form>

      <form className="card-base p-5 sm:p-6" onSubmit={(event) => { event.preventDefault(); void run('wallet', async () => { await adminApi('settings', 'PATCH', { walletTransfersEnabled: wallet.transfers, walletWithdrawalsEnabled: wallet.withdrawals, minWithdrawalUsd: Number(wallet.minWithdrawal), autoRenewEnabled: wallet.autoRenew, graceDays: Number(wallet.graceDays) }); return 'Wallet and renewal settings saved.'; }); }}>
        <h2 className="flex items-center gap-2 font-display text-base font-bold text-ink"><Wallet className="h-4 w-4 text-brand" /> Wallet, renewals &amp; billing controls</h2>
        <p className="mt-1 max-w-3xl text-xs leading-relaxed text-muted">These switches control customer wallet transfers, cash withdrawal requests, automatic wallet renewals and the grace period before an expired service is suspended. Default tax and currency display are stored above and on the Currency Rates page.</p>
        <div className="mt-4 grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          <div><label className="mb-1.5 block text-xs font-bold text-ink" htmlFor="w-min">Minimum withdrawal (USD)</label><input id="w-min" type="number" min={1} step="0.01" className="input-base" value={wallet.minWithdrawal} onChange={(event) => setWallet({ ...wallet, minWithdrawal: event.target.value })} required /></div>
          <div><label className="mb-1.5 block text-xs font-bold text-ink" htmlFor="w-grace">Renewal grace period (days)</label><input id="w-grace" type="number" min={0} max={30} className="input-base" value={wallet.graceDays} onChange={(event) => setWallet({ ...wallet, graceDays: event.target.value })} required /></div>
          <div className="flex flex-col gap-2.5 sm:col-span-2 lg:col-span-1 lg:justify-end">
            <label className="flex cursor-pointer items-center gap-2 text-xs font-bold text-ink"><input type="checkbox" checked={wallet.transfers} onChange={(event) => setWallet({ ...wallet, transfers: event.target.checked })} className="h-4 w-4 accent-[#64E83D]" /> Allow customer wallet transfers</label>
            <label className="flex cursor-pointer items-center gap-2 text-xs font-bold text-ink"><input type="checkbox" checked={wallet.withdrawals} onChange={(event) => setWallet({ ...wallet, withdrawals: event.target.checked })} className="h-4 w-4 accent-[#64E83D]" /> Allow withdrawal requests</label>
            <label className="flex cursor-pointer items-center gap-2 text-xs font-bold text-ink"><input type="checkbox" checked={wallet.autoRenew} onChange={(event) => setWallet({ ...wallet, autoRenew: event.target.checked })} className="h-4 w-4 accent-[#64E83D]" /> Automatic wallet renewals</label>
          </div>
        </div>
        <Button type="submit" size="md" className="mt-5" disabled={busy !== null}><Save className="h-4 w-4" /> {busy === 'wallet' ? 'Saving…' : 'Save wallet & renewal settings'}</Button>
        <Feedback message={feedback} />
      </form>

      <div className="card-base p-5 sm:p-6">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div><h2 className="font-display text-base font-bold text-ink">Customer testimonials</h2><p className="mt-1 max-w-2xl text-xs leading-relaxed text-muted">Only add real testimonials from real customers with their permission. When this list is empty, the homepage shows an honest empty state instead of invented quotes.</p></div>
          <Button type="button" size="sm" variant="secondary" onClick={() => setTestimonials([...testimonials, { name: '', role: '', quote: '', rating: 5 }])}><Plus className="h-3.5 w-3.5" /> Add testimonial</Button>
        </div>
        {testimonials.length === 0 ? <p className="mt-4 rounded-xl border border-dashed border-line px-4 py-6 text-center text-xs text-muted">No testimonials published. The homepage displays “No published testimonials yet” honestly.</p> : (
          <div className="mt-4 space-y-3">
            {testimonials.map((item, index) => (
              <div key={index} className="rounded-xl border border-line bg-elevated/30 p-4">
                <div className="grid gap-3 sm:grid-cols-[1fr_1fr_100px]">
                  <div><label className="mb-1 block text-[11px] font-bold text-ink" htmlFor={`t-name-${index}`}>Customer name</label><input id={`t-name-${index}`} className="input-base h-9 text-xs" value={item.name} onChange={(event) => setTestimonials(testimonials.map((row, i) => i === index ? { ...row, name: event.target.value } : row))} maxLength={80} /></div>
                  <div><label className="mb-1 block text-[11px] font-bold text-ink" htmlFor={`t-role-${index}`}>Role / company</label><input id={`t-role-${index}`} className="input-base h-9 text-xs" value={item.role ?? ''} onChange={(event) => setTestimonials(testimonials.map((row, i) => i === index ? { ...row, role: event.target.value } : row))} maxLength={80} /></div>
                  <div><label className="mb-1 block text-[11px] font-bold text-ink" htmlFor={`t-rating-${index}`}>Rating (1–5)</label><input id={`t-rating-${index}`} type="number" min={1} max={5} className="input-base h-9 text-xs" value={item.rating ?? 5} onChange={(event) => setTestimonials(testimonials.map((row, i) => i === index ? { ...row, rating: Number(event.target.value) } : row))} /></div>
                </div>
                <div className="mt-2"><label className="mb-1 block text-[11px] font-bold text-ink" htmlFor={`t-quote-${index}`}>Quote</label><textarea id={`t-quote-${index}`} className="input-base min-h-[70px] py-2 text-xs" value={item.quote} onChange={(event) => setTestimonials(testimonials.map((row, i) => i === index ? { ...row, quote: event.target.value } : row))} maxLength={600} /></div>
                <button type="button" className="mt-2 text-[11px] font-bold text-danger hover:underline" onClick={() => setTestimonials(testimonials.filter((_, i) => i !== index))}>Remove testimonial</button>
              </div>
            ))}
          </div>
        )}
        <Button type="button" size="md" className="mt-4" disabled={busy !== null} onClick={() => void run('testimonials', async () => {
          const cleaned = testimonials.map((item) => ({ name: item.name.trim(), role: item.role?.trim() || undefined, quote: item.quote.trim(), rating: item.rating ?? 5 })).filter((item) => item.name && item.quote.length >= 5);
          if (cleaned.length !== testimonials.length) throw new Error('Each testimonial needs a customer name and a quote of at least 5 characters. Remove empty rows first.');
          await adminApi('settings', 'PATCH', { testimonials: cleaned }); return 'Testimonials saved. The homepage updates immediately.';
        })}><Save className="h-4 w-4" /> {busy === 'testimonials' ? 'Saving…' : 'Save testimonials'}</Button>
        <Feedback message={feedback} />
      </div>
    </div>
  );
}

export { ActionButton, formatDate, roundMoney };
