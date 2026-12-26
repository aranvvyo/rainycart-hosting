'use client';

import { useCallback, useEffect, useState } from 'react';
import { CircleDollarSign, Clock, Wallet } from 'lucide-react';
import { Badge, Skeleton } from '@/components/ui';
import { adminApi, ActionButton, Feedback, useAdminAction } from '@/components/admin/admin-kit';
import { formatDateTime, formatMoney } from '@/lib/format';

interface WithdrawalRow {
  id: string; userId: string; amountUsd: number; payoutMethod: string; status: string; adminNote: string | null; createdAt: string; processedAt: string | null;
  payoutDetails?: Record<string, string> | null;
  user: { id: string; name: string; email: string };
}

const FILTERS = ['ALL', 'PENDING', 'APPROVED', 'PAID', 'REJECTED'];

export function WithdrawalsAdmin() {
  const { busy, feedback, run } = useAdminAction();
  const [rows, setRows] = useState<WithdrawalRow[] | null>(null);
  const [filter, setFilter] = useState('ALL');
  const [error, setError] = useState<string | null>(null);
  const [notes, setNotes] = useState<Record<string, string>>({});

  const load = useCallback(async () => {
    try {
      const result = await adminApi<WithdrawalRow[]>('withdrawals', 'GET');
      setRows(result);
      setNotes(Object.fromEntries(result.map((row) => [row.id, row.adminNote ?? ''])));
      setError(null);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not load withdrawals.');
    }
  }, []);
  useEffect(() => { void load(); }, [load]);

  if (error) return <p className="rounded-xl border border-danger/30 bg-danger/10 px-4 py-3 text-xs font-semibold text-danger">{error}</p>;
  if (!rows) return <Skeleton className="h-64 rounded-2xl" />;
  const visible = filter === 'ALL' ? rows : rows.filter((row) => row.status === filter);
  const pending = rows.filter((row) => row.status === 'PENDING').length;

  const act = (row: WithdrawalRow, action: 'approve' | 'reject' | 'mark-paid') => {
    const note = (notes[row.id] ?? '').trim();
    if (action === 'reject' && note.length < 3) {
      void run(`${action}:${row.id}`, async () => { throw new Error('Write a short rejection reason in the admin note first.'); });
      return;
    }
    void run(`${action}:${row.id}`, async () => {
      await adminApi(`withdrawals/${row.id}/${action}`, 'POST', { adminNote: note || null });
      await load();
      return action === 'approve' ? 'Withdrawal approved for payout.' : action === 'mark-paid' ? 'Withdrawal marked as paid.' : 'Withdrawal rejected and the held funds were refunded to the wallet.';
    });
  };

  return (
    <div>
      <div className="mb-5 flex flex-wrap gap-2">
        {FILTERS.map((item) => (
          <button key={item} type="button" onClick={() => setFilter(item)} className={`inline-flex h-9 items-center gap-1.5 rounded-xl border px-3 text-xs font-bold transition ${filter === item ? 'border-brand bg-brand text-brand-ink' : 'border-line bg-card text-muted hover:border-brand/40 hover:text-ink'}`}>
            {item === 'ALL' ? 'All' : item.charAt(0) + item.slice(1).toLowerCase()}
            <span className={`rounded-full px-1.5 py-0.5 text-[10px] font-extrabold ${filter === item ? 'bg-brand-ink/15' : 'bg-elevated text-muted'}`}>{item === 'ALL' ? rows.length : rows.filter((row) => row.status === item).length}</span>
          </button>
        ))}
      </div>
      <p className="mb-4 flex items-start gap-2 text-xs text-muted"><Clock className="mt-0.5 h-3.5 w-3.5 shrink-0 text-brand" /> {pending > 0 ? `${pending} withdrawal request${pending === 1 ? '' : 's'} waiting for payout. Funds are already held when a customer requests a withdrawal; rejecting refunds them through the ledger.` : 'No withdrawal requests are waiting for payout.'}</p>
      <Feedback message={feedback} />
      {visible.length === 0 ? (
        <div className="card-base px-5 py-10 text-center text-sm text-muted">No withdrawal requests in this view.</div>
      ) : (
        <div className="mt-4 space-y-4">
          {visible.map((row) => (
            <div key={row.id} className="card-base p-5 sm:p-6">
              <div className="flex flex-wrap items-start justify-between gap-3">
                <div className="min-w-0">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="flex items-center gap-1.5 text-sm font-bold text-ink"><Wallet className="h-4 w-4 text-brand" /> {row.user.name}</span>
                    <Badge variant={row.status === 'PENDING' ? 'warning' : row.status === 'PAID' || row.status === 'APPROVED' ? 'success' : 'danger'}>{row.status}</Badge>
                    <Badge variant="outline">{row.payoutMethod}</Badge>
                  </div>
                  <p className="mt-1 text-[11px] text-muted"><a href={`/admin/customers/${row.user.id}`} className="font-semibold text-ink hover:text-brand">{row.user.email}</a> · requested {formatDateTime(row.createdAt)}{row.processedAt ? ` · processed ${formatDateTime(row.processedAt)}` : ''}</p>
                  {row.payoutDetails && Object.keys(row.payoutDetails).length > 0 && (
                    <dl className="mt-3 grid gap-2 rounded-xl border border-line bg-elevated/40 p-3 text-[11px] sm:grid-cols-2">
                      {Object.entries(row.payoutDetails).filter(([, value]) => value).map(([key, value]) => (
                        <div key={key}><dt className="text-[9px] font-bold uppercase tracking-wider text-muted">{key.replace(/([A-Z])/g, ' $1')}</dt><dd className="mt-0.5 break-all font-mono font-semibold text-ink">{value}</dd></div>
                      ))}
                    </dl>
                  )}
                  {row.adminNote && <p className="mt-2 text-[11px] text-muted"><span className="font-bold">Admin note:</span> {row.adminNote}</p>}
                </div>
                <div className="text-right"><p className="flex items-center gap-1 font-display text-xl font-extrabold tracking-tight text-ink"><CircleDollarSign className="h-4 w-4 text-brand" /> {formatMoney(Number(row.amountUsd), 'USD')}</p><p className="text-[10px] text-muted">USD base</p></div>
              </div>
              {(row.status === 'PENDING' || row.status === 'APPROVED') && (
                <div className="mt-4 grid gap-3 border-t border-line pt-4 sm:grid-cols-[1fr_auto_auto_auto] sm:items-end">
                  <div><label className="mb-1 block text-[10px] font-bold text-ink" htmlFor={`w-note-${row.id}`}>Admin note (required to reject)</label><input id={`w-note-${row.id}`} className="input-base h-9 text-xs" value={notes[row.id] ?? ''} onChange={(event) => setNotes({ ...notes, [row.id]: event.target.value })} placeholder="Payout reference or rejection reason" maxLength={300} /></div>
                  {row.status === 'PENDING' && <ActionButton size="sm" variant="primary" busy={busy === `approve:${row.id}`} onClick={() => act(row, 'approve')}>Approve</ActionButton>}
                  <ActionButton size="sm" variant="secondary" busy={busy === `mark-paid:${row.id}`} confirmText={`Mark this ${formatMoney(Number(row.amountUsd), 'USD')} withdrawal as paid? Confirm the payout was sent first.`} onClick={() => act(row, 'mark-paid')}>Mark paid</ActionButton>
                  <ActionButton size="sm" variant="danger" busy={busy === `reject:${row.id}`} confirmText="Reject this withdrawal and refund the held amount to the customer wallet?" onClick={() => act(row, 'reject')}>Reject &amp; refund</ActionButton>
                </div>
              )}
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
