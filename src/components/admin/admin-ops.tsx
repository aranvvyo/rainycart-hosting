'use client';

import { useCallback, useEffect, useState } from 'react';
import { CheckCircle2, Clock, KeyRound, Mail, ShieldCheck, UserCog, UserPlus, XCircle } from 'lucide-react';
import { Badge, Button, Skeleton } from '@/components/ui';
import { adminApi, ActionButton, Feedback, useAdminAction } from '@/components/admin/admin-kit';
import { formatDateTime, formatMoney, relativeTime } from '@/lib/format';

/* ------------------------------- Admin team ------------------------------- */

interface TeamData {
  staff: { id: string; name: string; email: string; status: string; twoFactorEnabled: boolean; lastLoginAt: string | null; createdAt: string; role: { id: string; key: string; name: string }; _count: { sessions: number } }[];
  invites: { id: string; email: string; name: string; status: string; expiresAt: string; createdAt: string; acceptedAt: string | null; role: { key: string; name: string }; invitedBy: { name: string; email: string } | null }[];
  roles: { id: string; key: string; name: string; description: string | null }[];
  loginEvents: { id: string; email: string; success: boolean; reason: string | null; ip: string | null; createdAt: string; user: { name: string } | null }[];
}

export function AdminTeamAdmin({ currentUserId }: { currentUserId: string }) {
  const { busy, feedback, run } = useAdminAction();
  const [data, setData] = useState<TeamData | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [invite, setInvite] = useState({ name: '', email: '', roleKey: 'ADMIN' });
  const [inviteLink, setInviteLink] = useState<string | null>(null);
  const [roleDrafts, setRoleDrafts] = useState<Record<string, string>>({});

  const load = useCallback(async () => {
    try {
      const result = await adminApi<TeamData>('admins', 'GET');
      setData(result);
      setRoleDrafts(Object.fromEntries(result.staff.map((member) => [member.id, member.role.key])));
      setError(null);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not load administrators.');
    }
  }, []);
  useEffect(() => { void load(); }, [load]);

  const inviteStaff = (event: React.FormEvent) => {
    event.preventDefault();
    void run('invite', async () => {
      const result = await adminApi<{ email: string; delivered: boolean; providerError?: string; devInviteUrl?: string }>('admins/invite', 'POST', { name: invite.name.trim(), email: invite.email.trim(), roleKey: invite.roleKey });
      setInvite({ name: '', email: '', roleKey: invite.roleKey });
      setInviteLink(result.devInviteUrl ?? null);
      await load();
      if (result.delivered) return `Invitation emailed to ${result.email} and accepted by Resend.`;
      if (result.devInviteUrl) return `Invitation created for ${result.email}. Email was not sent, so copy the one-time link below.`;
      return `Invitation created for ${result.email}, but Resend did not accept the email${result.providerError ? `: ${result.providerError}` : '.'} Fix email settings, revoke this invite and send it again.`;
    });
  };

  if (error) return <p className="rounded-xl border border-danger/30 bg-danger/10 px-4 py-3 text-xs font-semibold text-danger">{error}</p>;
  if (!data) return <Skeleton className="h-64 rounded-2xl" />;

  return (
    <div className="space-y-6">
      <div className="card-base p-5 sm:p-6">
        <h2 className="flex items-center gap-2 font-display text-base font-bold text-ink"><UserPlus className="h-4 w-4 text-brand" /> Invite an administrator</h2>
        <p className="mt-1 max-w-3xl text-xs leading-relaxed text-muted">Public admin registration is disabled. Invite a staff member, assign a role and send a one-time 72-hour link. The invitee sets their own password on the acceptance page. Every invite, role change, suspension and acceptance is written to the audit log.</p>
        <form onSubmit={inviteStaff} className="mt-4 grid gap-3 sm:grid-cols-2 lg:grid-cols-4 lg:items-end">
          <div><label className="mb-1 block text-[11px] font-bold text-ink" htmlFor="inv-name">Full name *</label><input id="inv-name" className="input-base h-10 text-sm" value={invite.name} onChange={(event) => setInvite({ ...invite, name: event.target.value })} required minLength={2} maxLength={100} placeholder="Priya Nair" /></div>
          <div><label className="mb-1 block text-[11px] font-bold text-ink" htmlFor="inv-email">Work email *</label><input id="inv-email" type="email" className="input-base h-10 text-sm" value={invite.email} onChange={(event) => setInvite({ ...invite, email: event.target.value })} required placeholder="priya@rainycart.host" /></div>
          <div><label className="mb-1 block text-[11px] font-bold text-ink" htmlFor="inv-role">Role *</label><select id="inv-role" className="input-base h-10 text-sm" value={invite.roleKey} onChange={(event) => setInvite({ ...invite, roleKey: event.target.value })}>{data.roles.map((role) => <option key={role.key} value={role.key}>{role.name}</option>)}</select></div>
          <Button type="submit" size="md" disabled={busy !== null}>{busy === 'invite' ? 'Sending…' : <><Mail className="h-4 w-4" /> Send invitation</>}</Button>
        </form>
        {inviteLink && (
          <div className="mt-3 rounded-xl border border-brand/30 bg-brand-soft px-3.5 py-3 text-xs">
            <p className="font-bold text-ink">Development invitation link (shown once):</p>
            <p className="mt-1 break-all font-mono text-[11px] text-brand">{inviteLink}</p>
          </div>
        )}
        <Feedback message={feedback} />
      </div>

      <div className="card-base overflow-hidden">
        <div className="border-b border-line px-5 py-4"><h2 className="flex items-center gap-2 font-display text-base font-bold text-ink"><UserCog className="h-4 w-4 text-brand" /> Staff accounts</h2><p className="mt-0.5 text-xs text-muted">Activate, suspend or change the role of an administrator. Suspending signs the account out everywhere. Super Admin accounts cannot be suspended and the last active Super Admin cannot be demoted.</p></div>
        <div className="divide-y divide-line">
          {data.staff.map((member) => (
            <div key={member.id} className="flex flex-wrap items-end gap-3 px-5 py-4">
              <div className="min-w-[200px] flex-1">
                <div className="flex flex-wrap items-center gap-2"><p className="text-sm font-bold text-ink">{member.name}</p><Badge variant={member.status === 'ACTIVE' ? 'success' : 'danger'}>{member.status}</Badge>{member.id === currentUserId && <Badge variant="outline">You</Badge>}{member.twoFactorEnabled && <Badge variant="success">2FA on</Badge>}</div>
                <p className="mt-0.5 text-[11px] text-muted">{member.email} · {member._count.sessions} session{member._count.sessions === 1 ? '' : 's'} · last sign-in {member.lastLoginAt ? formatDateTime(member.lastLoginAt) : 'never'}</p>
              </div>
              <div><label className="mb-1 block text-[10px] font-bold text-ink" htmlFor={`role-${member.id}`}>Role</label><select id={`role-${member.id}`} className="input-base h-9 text-xs" value={roleDrafts[member.id] ?? member.role.key} disabled={member.id === currentUserId || busy !== null} onChange={(event) => setRoleDrafts({ ...roleDrafts, [member.id]: event.target.value })}>{data.roles.map((role) => <option key={role.key} value={role.key}>{role.name}</option>)}</select></div>
              <ActionButton size="sm" variant="secondary" busy={busy === `role:${member.id}`} disabled={member.id === currentUserId || (roleDrafts[member.id] ?? member.role.key) === member.role.key} onClick={() => run(`role:${member.id}`, async () => { await adminApi(`admins/${member.id}`, 'PATCH', { roleKey: roleDrafts[member.id] }); await load(); return `${member.name}'s role updated.`; })}>Save role</ActionButton>
              <ActionButton size="sm" variant={member.status === 'ACTIVE' ? 'danger' : 'primary'} busy={busy === `status:${member.id}`} disabled={member.id === currentUserId || member.role.key === 'SUPER_ADMIN'} confirmText={member.status === 'ACTIVE' ? `Suspend ${member.name} and sign out all of their sessions?` : `Reactivate ${member.name}?`} onClick={() => run(`status:${member.id}`, async () => { await adminApi(`admins/${member.id}`, 'PATCH', { status: member.status === 'ACTIVE' ? 'SUSPENDED' : 'ACTIVE' }); await load(); return member.status === 'ACTIVE' ? `${member.name} suspended.` : `${member.name} reactivated.`; })}>{member.status === 'ACTIVE' ? 'Suspend' : 'Activate'}</ActionButton>
            </div>
          ))}
        </div>
      </div>

      <div className="grid gap-6 xl:grid-cols-2">
        <div className="card-base overflow-hidden">
          <div className="border-b border-line px-5 py-4"><h2 className="flex items-center gap-2 font-display text-base font-bold text-ink"><KeyRound className="h-4 w-4 text-brand" /> Invitations</h2></div>
          {data.invites.length === 0 ? <p className="px-5 py-6 text-xs text-muted">No admin invitations yet.</p> : (
            <div className="divide-y divide-line">
              {data.invites.map((row) => {
                const expired = row.status === 'PENDING' && new Date(row.expiresAt) < new Date();
                return (
                  <div key={row.id} className="flex flex-wrap items-center gap-3 px-5 py-3.5">
                    <div className="min-w-0 flex-1">
                      <div className="flex flex-wrap items-center gap-2"><p className="text-xs font-bold text-ink">{row.name}</p><Badge variant={row.status === 'ACCEPTED' ? 'success' : row.status === 'PENDING' && !expired ? 'warning' : 'neutral'}>{expired ? 'EXPIRED' : row.status}</Badge><Badge variant="outline">{row.role.name}</Badge></div>
                      <p className="mt-0.5 text-[11px] text-muted">{row.email} · invited {relativeTime(row.createdAt)}{row.invitedBy ? ` by ${row.invitedBy.name}` : ''} · expires {formatDateTime(row.expiresAt)}</p>
                    </div>
                    {row.status === 'PENDING' && !expired && (
                      <ActionButton size="sm" variant="danger" busy={busy === `revoke:${row.id}`} confirmText={`Revoke the invitation for ${row.email}?`} onClick={() => run(`revoke:${row.id}`, async () => { await adminApi(`admins/invite/${row.id}`, 'PATCH', {}); await load(); return 'Invitation revoked.'; })}><XCircle className="h-3.5 w-3.5" /> Revoke</ActionButton>
                    )}
                  </div>
                );
              })}
            </div>
          )}
        </div>

        <div className="card-base overflow-hidden">
          <div className="border-b border-line px-5 py-4"><h2 className="flex items-center gap-2 font-display text-base font-bold text-ink"><ShieldCheck className="h-4 w-4 text-brand" /> Administrator login history</h2><p className="mt-0.5 text-xs text-muted">Recent successful and failed staff sign-in attempts.</p></div>
          {data.loginEvents.length === 0 ? <p className="px-5 py-6 text-xs text-muted">No administrator sign-in attempts recorded yet.</p> : (
            <div className="max-h-[420px] divide-y divide-line overflow-y-auto">
              {data.loginEvents.map((event) => (
                <div key={event.id} className="flex flex-wrap items-center gap-3 px-5 py-3">
                  {event.success ? <CheckCircle2 className="h-3.5 w-3.5 shrink-0 text-brand" /> : <XCircle className="h-3.5 w-3.5 shrink-0 text-danger" />}
                  <div className="min-w-0 flex-1"><p className="truncate text-xs font-bold text-ink">{event.user?.name ?? event.email} <span className="font-normal text-muted">· {event.email}</span></p><p className="mt-0.5 text-[10px] text-muted">{event.success ? 'Signed in' : `Failed (${event.reason ?? 'unknown'})`} · IP {event.ip ?? 'unknown'} · {formatDateTime(event.createdAt)}</p></div>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}

/* --------------------------------- Refunds -------------------------------- */

interface RefundRow {
  id: string; refundNumber: string; amountUsd: number; reason: string; status: string; method: string; adminNote: string | null; processedAt: string | null; createdAt: string;
  user: { id: string; name: string; email: string };
  order: { id: string; orderNumber: string; status: string; baseTotalUsd: number; currency: string };
  processedBy: { name: string; email: string } | null;
}

const STATUS_FILTERS = ['ALL', 'PENDING', 'APPROVED', 'REJECTED'];

export function RefundsAdmin() {
  const { busy, feedback, run } = useAdminAction();
  const [rows, setRows] = useState<RefundRow[] | null>(null);
  const [filter, setFilter] = useState('ALL');
  const [error, setError] = useState<string | null>(null);
  const [drafts, setDrafts] = useState<Record<string, { amount: string; method: string; note: string }>>({});

  const load = useCallback(async () => {
    try {
      const result = await adminApi<RefundRow[]>('refunds', 'GET');
      setRows(result);
      setDrafts(Object.fromEntries(result.map((row) => [row.id, { amount: Number(row.amountUsd).toFixed(2), method: 'WALLET', note: '' }])));
      setError(null);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not load refunds.');
    }
  }, []);
  useEffect(() => { void load(); }, [load]);

  if (error) return <p className="rounded-xl border border-danger/30 bg-danger/10 px-4 py-3 text-xs font-semibold text-danger">{error}</p>;
  if (!rows) return <Skeleton className="h-64 rounded-2xl" />;
  const visible = filter === 'ALL' ? rows : rows.filter((row) => row.status === filter);
  const pendingCount = rows.filter((row) => row.status === 'PENDING').length;

  return (
    <div>
      <div className="mb-5 flex flex-wrap gap-2">
        {STATUS_FILTERS.map((item) => (
          <button key={item} type="button" onClick={() => setFilter(item)} className={`inline-flex h-9 items-center gap-1.5 rounded-xl border px-3 text-xs font-bold transition ${filter === item ? 'border-brand bg-brand text-brand-ink' : 'border-line bg-card text-muted hover:border-brand/40 hover:text-ink'}`}>
            {item === 'ALL' ? 'All' : item.charAt(0) + item.slice(1).toLowerCase()}
            <span className={`rounded-full px-1.5 py-0.5 text-[10px] font-extrabold ${filter === item ? 'bg-brand-ink/15' : 'bg-elevated text-muted'}`}>{item === 'ALL' ? rows.length : rows.filter((row) => row.status === item).length}</span>
          </button>
        ))}
      </div>
      <p className="mb-4 text-xs text-muted">{pendingCount > 0 ? `${pendingCount} refund request${pendingCount === 1 ? '' : 's'} waiting for review.` : 'No refund requests are waiting for review.'} Approved refunds are credited to the customer USD wallet through the ledger. Approving can never exceed the order&apos;s captured USD base total.</p>
      <Feedback message={feedback} />
      {visible.length === 0 ? (
        <div className="card-base px-5 py-10 text-center text-sm text-muted">No refund requests in this view. Customers can request a refund from their invoice page.</div>
      ) : (
        <div className="mt-4 space-y-4">
          {visible.map((row) => {
            const draft = drafts[row.id] ?? { amount: Number(row.amountUsd).toFixed(2), method: 'WALLET', note: '' };
            return (
              <div key={row.id} className="card-base p-5 sm:p-6">
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <div className="min-w-0">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="font-mono text-sm font-bold text-ink">{row.refundNumber}</span>
                      <Badge variant={row.status === 'PENDING' ? 'warning' : row.status === 'APPROVED' ? 'success' : 'danger'}>{row.status}</Badge>
                      <Badge variant="outline">{row.method === 'WALLET' ? 'Wallet refund' : 'Original payment'}</Badge>
                    </div>
                    <p className="mt-1 text-xs text-muted"><a href={`/admin/customers/${row.user.id}`} className="font-bold text-ink hover:text-brand">{row.user.name}</a> · {row.user.email} · order <a href={`/admin/orders/${row.order.id}`} className="font-mono font-bold text-brand hover:underline">{row.order.orderNumber}</a> ({row.order.status.toLowerCase()})</p>
                    <p className="mt-2 max-w-3xl text-xs leading-relaxed text-ink/90"><span className="font-bold">Reason:</span> {row.reason}</p>
                    <p className="mt-1 text-[11px] text-muted">Requested {formatDateTime(row.createdAt)} · order captured {formatMoney(Number(row.order.baseTotalUsd), 'USD')} · requested {formatMoney(Number(row.amountUsd), 'USD')}</p>
                    {row.adminNote && <p className="mt-1 text-[11px] text-muted"><span className="font-bold">Admin note:</span> {row.adminNote}{row.processedBy ? ` · ${row.processedBy.name}` : ''}{row.processedAt ? ` · ${formatDateTime(row.processedAt)}` : ''}</p>}
                  </div>
                  <div className="text-right"><p className="font-display text-xl font-extrabold tracking-tight text-ink">{formatMoney(Number(row.amountUsd), 'USD')}</p><p className="text-[10px] text-muted">USD base</p></div>
                </div>
                {row.status === 'PENDING' && (
                  <div className="mt-4 grid gap-3 border-t border-line pt-4 sm:grid-cols-2 lg:grid-cols-[130px_150px_1fr_auto_auto] lg:items-end">
                    <div><label className="mb-1 block text-[10px] font-bold text-ink" htmlFor={`amt-${row.id}`}>Approve amount (USD)</label><input id={`amt-${row.id}`} type="number" min="0.01" max={Number(row.amountUsd)} step="0.01" className="input-base h-9 text-xs" value={draft.amount} onChange={(event) => setDrafts({ ...drafts, [row.id]: { ...draft, amount: event.target.value } })} /></div>
                    <div><label className="mb-1 block text-[10px] font-bold text-ink" htmlFor={`method-${row.id}`}>Method</label><select id={`method-${row.id}`} className="input-base h-9 text-xs" value={draft.method} onChange={(event) => setDrafts({ ...drafts, [row.id]: { ...draft, method: event.target.value } })}><option value="WALLET">Wallet credit</option><option value="ORIGINAL">Original payment (if supported)</option></select></div>
                    <div><label className="mb-1 block text-[10px] font-bold text-ink" htmlFor={`note-${row.id}`}>Admin note {draft.method === 'ORIGINAL' ? '' : '(optional)'}</label><input id={`note-${row.id}`} className="input-base h-9 text-xs" value={draft.note} onChange={(event) => setDrafts({ ...drafts, [row.id]: { ...draft, note: event.target.value } })} placeholder="Reason for approval or rejection" maxLength={500} /></div>
                    <ActionButton size="sm" variant="primary" busy={busy === `approve:${row.id}`} confirmText={`Approve a $${Number(draft.amount).toFixed(2)} refund for ${row.order.orderNumber}? This credits the customer wallet through the ledger.`} onClick={() => run(`approve:${row.id}`, async () => { const result = await adminApi<{ approvedUsd: number; full: boolean }>(`refunds/${row.id}/approve`, 'POST', { amountUsd: Number(draft.amount), method: draft.method, adminNote: draft.note.trim() || null }); await load(); return `Refund approved: $${result.approvedUsd.toFixed(2)} credited to the wallet${result.full ? '. The order is now fully refunded.' : ' (partial refund).'}`; })}>Approve refund</ActionButton>
                    <ActionButton size="sm" variant="danger" busy={busy === `reject:${row.id}`} onClick={() => run(`reject:${row.id}`, async () => { if (draft.note.trim().length < 3) throw new Error('Write a short rejection reason in the admin note first.'); await adminApi(`refunds/${row.id}/reject`, 'POST', { adminNote: draft.note.trim() }); await load(); return 'Refund request rejected and the customer was notified.'; })}>Reject</ActionButton>
                  </div>
                )}
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}

export { Clock };
