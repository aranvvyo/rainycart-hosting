'use client';

import { useState } from 'react';
import { Archive, ArchiveRestore, Ban, CircleCheck, Power, RefreshCw, RotateCcw, Save, Send, Star, Trash2, Undo2, Wallet, XCircle } from 'lucide-react';
import { Button } from '@/components/ui';
import { adminApi, ActionButton, Feedback, useAdminAction } from '@/components/admin/admin-kit';

/* ------------------------------ Order actions ----------------------------- */

export function AdminOrderActions({ orderId, status }: { orderId: string; status: string }) {
  const { busy, feedback, run } = useAdminAction();
  const canRetry = ['PAID', 'PROVISIONING', 'PROVISIONING_FAILED'].includes(status);
  const canCancel = ['PENDING_PAYMENT', 'FAILED'].includes(status);
  const canRefund = ['PAID', 'PROVISIONING', 'PROVISIONING_FAILED', 'ACTIVE', 'SUSPENDED', 'EXPIRED'].includes(status);

  return (
    <div>
      <div className="flex flex-wrap gap-2">
        {canRetry && (
          <ActionButton
            variant="primary"
            size="md"
            busy={busy === 'retry'}
            onClick={() =>
              run('retry', async () => {
                const result = await adminApi<{ message: string }>(`orders/${orderId}/retry`, 'POST', {});
                return result.message;
              })
            }
          >
            <RefreshCw className="h-3.5 w-3.5" /> Retry provisioning
          </ActionButton>
        )}
        {canCancel && (
          <ActionButton
            variant="secondary"
            size="md"
            busy={busy === 'cancel'}
            confirmText="Cancel this unpaid order? The invoice is voided and pending payment sessions are closed."
            onClick={() => run('cancel', async () => { await adminApi(`orders/${orderId}/cancel`, 'POST', {}); return 'Order cancelled.'; })}
          >
            <Ban className="h-3.5 w-3.5" /> Cancel unpaid order
          </ActionButton>
        )}
        {canRefund && (
          <ActionButton
            variant="danger"
            size="md"
            busy={busy === 'refund'}
            confirmText="Refund this order to the customer's USD wallet, mark it REFUNDED and cancel its services? Pterodactyl servers are terminated on the panel. This cannot be undone."
            onClick={() => run('refund', async () => {
              const result = await adminApi<{ amountUsd: number; orderNumber: string }>(`orders/${orderId}/refund-wallet`, 'POST', {});
              return `Refunded $${result.amountUsd.toFixed(2)} to the customer wallet for ${result.orderNumber}.`;
            })}
          >
            <Undo2 className="h-3.5 w-3.5" /> Refund to wallet
          </ActionButton>
        )}
        {!canRetry && !canCancel && !canRefund && <span className="text-xs text-muted">No order-level actions are available in this status.</span>}
      </div>
      <Feedback message={feedback} />
    </div>
  );
}

/* ----------------------------- Service actions ---------------------------- */

export function AdminServicePanel({
  service,
}: {
  service: { id: string; name: string; status: string; type: string; hasMapping: boolean; fulfillment: string; ipAddress: string | null; operatingSystem: string | null; archivedAt?: string | null };
}) {
  const { busy, feedback, run } = useAdminAction();
  const [form, setForm] = useState({ ipAddress: '', hostname: '', username: '', password: '', note: '', os: service.operatingSystem ?? '', location: '' });
  const canActivate = !service.hasMapping && ['PENDING', 'PROVISIONING'].includes(service.status);
  const canSuspend = !['SUSPENDED', 'CANCELLED', 'TERMINATED'].includes(service.status);
  const canUnsuspend = ['SUSPENDED', 'EXPIRED'].includes(service.status);
  const canTerminate = !['CANCELLED', 'TERMINATED'].includes(service.status);
  const canArchive = ['CANCELLED', 'TERMINATED'].includes(service.status) && !service.archivedAt;

  return (
    <div className="rounded-xl border border-line bg-elevated/30 p-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <p className="text-sm font-bold text-ink">{service.name} {service.archivedAt && <span className="ml-1 rounded-full border border-line px-2 py-0.5 text-[10px] font-bold text-muted">Archived</span>}</p>
          <p className="mt-0.5 text-[11px] text-muted">{service.type} · {service.fulfillment} · {service.hasMapping ? 'Pterodactyl mapping present' : 'No panel mapping'}{service.ipAddress ? ` · IP ${service.ipAddress}` : ''}</p>
        </div>
        <div className="flex flex-wrap gap-2">
          {canSuspend && (
            <ActionButton size="sm" variant="secondary" busy={busy === 'suspend'} confirmText={service.hasMapping ? 'Suspend this server on the Pterodactyl panel too?' : 'Mark this service as suspended?'} onClick={() => run('suspend', async () => { await adminApi(`services/${service.id}/suspend`, 'POST', {}); return 'Service suspended.'; })}>
              <Power className="h-3.5 w-3.5" /> Suspend
            </ActionButton>
          )}
          {canUnsuspend && (
            <ActionButton size="sm" variant="primary" busy={busy === 'unsuspend'} onClick={() => run('unsuspend', async () => { await adminApi(`services/${service.id}/unsuspend`, 'POST', {}); return 'Service unsuspended.'; })}>
              <CircleCheck className="h-3.5 w-3.5" /> Unsuspend
            </ActionButton>
          )}
          {canTerminate && (
            <ActionButton size="sm" variant="danger" busy={busy === 'terminate'} confirmText={service.hasMapping ? 'Terminate this service and DELETE the server on the Pterodactyl panel? This cannot be undone.' : 'Mark this service as terminated? This cannot be undone.'} onClick={() => run('terminate', async () => { await adminApi(`services/${service.id}/terminate`, 'POST', {}); return 'Service terminated.'; })}>
              <Trash2 className="h-3.5 w-3.5" /> Terminate
            </ActionButton>
          )}
          {canArchive && (
            <ActionButton size="sm" variant="secondary" busy={busy === 'archive'} confirmText="Archive this ended service? It stays in admin order history and billing records but is hidden from the customer dashboard." onClick={() => run('archive', async () => { await adminApi(`services/${service.id}/archive`, 'POST', {}); return 'Service archived. It is hidden from the customer dashboard.'; })}>
              <Archive className="h-3.5 w-3.5" /> Archive
            </ActionButton>
          )}
          {service.archivedAt && (
            <ActionButton size="sm" variant="secondary" busy={busy === 'unarchive'} onClick={() => run('unarchive', async () => { await adminApi(`services/${service.id}/unarchive`, 'POST', {}); return 'Service restored to the customer dashboard.'; })}>
              <ArchiveRestore className="h-3.5 w-3.5" /> Unarchive
            </ActionButton>
          )}
        </div>
      </div>

      {canActivate && (
        <form
          className="mt-4 border-t border-line pt-4"
          onSubmit={(event) => {
            event.preventDefault();
            void run('activate', async () => {
              await adminApi(`services/${service.id}/activate`, 'POST', {
                ipAddress: form.ipAddress.trim(),
                hostname: form.hostname.trim() || null,
                username: form.username.trim() || null,
                password: form.password || null,
                note: form.note.trim() || null,
              });
              return 'Service activated. The customer was notified and can now see the server details.';
            });
          }}
        >
          <p className="text-xs font-bold text-ink">Manual activation — enter the delivered server details</p>
          <p className="mt-1 text-[11px] leading-relaxed text-muted">This records the server as delivered, sets the next renewal date one billing cycle from now, saves the credentials encrypted, marks the order ACTIVE and notifies the customer. Only enter real details from your infrastructure provider.</p>
          <div className="mt-3 grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
            <div><label className="mb-1 block text-[11px] font-bold text-ink" htmlFor={`ip-${service.id}`}>IP address *</label><input id={`ip-${service.id}`} className="input-base h-9 text-xs" value={form.ipAddress} onChange={(event) => setForm({ ...form, ipAddress: event.target.value })} required placeholder="203.0.113.10" /></div>
            <div><label className="mb-1 block text-[11px] font-bold text-ink" htmlFor={`host-${service.id}`}>Hostname</label><input id={`host-${service.id}`} className="input-base h-9 text-xs" value={form.hostname} onChange={(event) => setForm({ ...form, hostname: event.target.value })} placeholder="vps-01.example.net" /></div>
            <div><label className="mb-1 block text-[11px] font-bold text-ink" htmlFor={`user-${service.id}`}>Username</label><input id={`user-${service.id}`} className="input-base h-9 text-xs" value={form.username} onChange={(event) => setForm({ ...form, username: event.target.value })} placeholder="Administrator" autoComplete="off" /></div>
            <div><label className="mb-1 block text-[11px] font-bold text-ink" htmlFor={`pass-${service.id}`}>Password</label><input id={`pass-${service.id}`} type="text" className="input-base h-9 font-mono text-xs" value={form.password} onChange={(event) => setForm({ ...form, password: event.target.value })} placeholder="Delivered password (encrypted at rest)" autoComplete="off" /></div>
            <div className="sm:col-span-2"><label className="mb-1 block text-[11px] font-bold text-ink" htmlFor={`note-${service.id}`}>Note for the customer (optional)</label><input id={`note-${service.id}`} className="input-base h-9 text-xs" value={form.note} onChange={(event) => setForm({ ...form, note: event.target.value })} placeholder="RDP port 3389, login with the credentials above" /></div>
          </div>
          <div className="mt-3">
            <Button type="submit" size="sm" disabled={busy !== null || form.ipAddress.trim().length < 3}>{busy === 'activate' ? 'Activating…' : 'Activate service and notify customer'}</Button>
          </div>
        </form>
      )}

      <Feedback message={feedback} />
    </div>
  );
}

/* ---------------------------- Customer actions ---------------------------- */

export function AdminCustomerPanel({ userId, status, walletUsd, isSelf, roleKey }: { userId: string; status: string; walletUsd: number; isSelf: boolean; roleKey: string }) {
  const { busy, feedback, run } = useAdminAction();
  const [amount, setAmount] = useState('');
  const [description, setDescription] = useState('');
  const [reason, setReason] = useState('');
  const nextStatus = status === 'ACTIVE' ? 'SUSPENDED' : 'ACTIVE';
  const statusLocked = isSelf || roleKey === 'SUPER_ADMIN';
  const reasonReady = reason.trim().length >= 3;

  return (
    <div className="space-y-5">
      <div>
        <h2 className="font-display text-base font-bold text-ink">Account controls</h2>
        <p className="mt-1 text-xs leading-relaxed text-muted">Banning blocks sign-in, orders and service actions and revokes all active sessions immediately. Suspending blocks sign-in and revokes sessions. Server records and invoices stay intact. Super Admin accounts are protected.</p>
        <div className="mt-3">
          <label className="mb-1 block text-[11px] font-bold text-ink" htmlFor="status-reason">Reason for ban or unban (required) *</label>
          <input id="status-reason" className="input-base h-10 text-sm" value={reason} onChange={(event) => setReason(event.target.value)} maxLength={300} placeholder="Policy violation, ticket #123, chargeback review" />
        </div>
        <div className="mt-3 flex flex-wrap gap-2">
          {status === 'BANNED' ? (
            <ActionButton
              variant="primary"
              size="md"
              busy={busy === 'unban'}
              disabled={statusLocked || !reasonReady}
              confirmText="Unban this account and restore ACTIVE status?"
              onClick={() => run('unban', async () => { await adminApi(`customers/${userId}/unban`, 'POST', { reason: reason.trim(), confirm: true }); setReason(''); return 'Account is now ACTIVE.'; })}
            >
              <CircleCheck className="h-4 w-4" /> Unban account
            </ActionButton>
          ) : (
            <>
              <ActionButton
                variant={nextStatus === 'SUSPENDED' ? 'danger' : 'primary'}
                size="md"
                busy={busy === 'status'}
                disabled={statusLocked}
                confirmText={nextStatus === 'SUSPENDED' ? 'Suspend this account and sign out all of its sessions?' : 'Reactivate this account?'}
                onClick={() => run('status', async () => { await adminApi(`customers/${userId}`, 'PATCH', { status: nextStatus }); return `Account is now ${nextStatus}.`; })}
              >
                {nextStatus === 'SUSPENDED' ? <XCircle className="h-4 w-4" /> : <CircleCheck className="h-4 w-4" />} {nextStatus === 'SUSPENDED' ? 'Suspend account' : 'Reactivate account'}
              </ActionButton>
              <ActionButton
                variant="danger"
                size="md"
                busy={busy === 'ban'}
                disabled={statusLocked || !reasonReady || roleKey === 'SUPER_ADMIN'}
                confirmText="Ban this account? Login, orders and service actions are blocked and all sessions are revoked immediately."
                onClick={() => run('ban', async () => { await adminApi(`customers/${userId}/ban`, 'POST', { reason: reason.trim(), confirm: true }); setReason(''); return 'Account is now BANNED.'; })}
              >
                <Ban className="h-4 w-4" /> Ban account
              </ActionButton>
            </>
          )}
          {isSelf && <span className="self-center text-[11px] text-muted">You cannot change the status of your own account.</span>}
          {!statusLocked && !reasonReady && <span className="self-center text-[11px] text-muted">Enter a reason to enable ban or unban.</span>}
        </div>
      </div>

      <form
        className="border-t border-line pt-5"
        onSubmit={(event) => {
          event.preventDefault();
          const value = Number(amount);
          if (!Number.isFinite(value) || value === 0) return;
          void run('wallet', async () => {
            const result = await adminApi<{ balanceUsd: number }>(`wallets/${userId}/adjust`, 'POST', { amountUsd: value, description: description.trim() });
            setAmount('');
            setDescription('');
            return `Wallet adjusted. New balance: $${result.balanceUsd.toFixed(2)}.`;
          });
        }}
      >
        <h2 className="font-display text-base font-bold text-ink">Wallet adjustment</h2>
        <p className="mt-1 text-xs leading-relaxed text-muted">Current wallet balance: <strong className="text-ink">${walletUsd.toFixed(2)}</strong>. Use a positive amount to credit and a negative amount to debit. Every adjustment is written to the wallet ledger and audit log, and the customer is notified.</p>
        <div className="mt-3 grid gap-3 sm:grid-cols-[140px_1fr_auto] sm:items-end">
          <div><label className="mb-1 block text-[11px] font-bold text-ink" htmlFor="wallet-amount">Amount (USD)</label><input id="wallet-amount" className="input-base h-10 text-sm" inputMode="decimal" value={amount} onChange={(event) => setAmount(event.target.value)} placeholder="-5.00 or 25" required /></div>
          <div><label className="mb-1 block text-[11px] font-bold text-ink" htmlFor="wallet-desc">Reason</label><input id="wallet-desc" className="input-base h-10 text-sm" value={description} onChange={(event) => setDescription(event.target.value)} placeholder="Goodwill credit, ticket #123" required minLength={3} maxLength={200} /></div>
          <Button type="submit" size="md" disabled={busy !== null || !amount || description.trim().length < 3}>{busy === 'wallet' ? 'Applying…' : 'Apply adjustment'}</Button>
        </div>
      </form>
      <Feedback message={feedback} />
    </div>
  );
}

/* ------------------------- Customer favourite toggle ----------------------- */

export function AdminFavoriteButton({ customerId, initialFavorite }: { customerId: string; initialFavorite: boolean }) {
  const { busy, feedback, run } = useAdminAction();
  const [favorite, setFavorite] = useState(initialFavorite);
  return (
    <div>
      <ActionButton
        size="sm"
        variant={favorite ? 'primary' : 'secondary'}
        busy={busy === 'favorite'}
        onClick={() =>
          run('favorite', async () => {
            const result = await adminApi<{ favorite: boolean }>(`customers/${customerId}/favorite`, 'POST', {});
            setFavorite(result.favorite);
            return result.favorite ? 'Added to your favourite customers.' : 'Removed from your favourite customers.';
          })
        }
      >
        <Star className={favorite ? 'h-3.5 w-3.5 fill-current' : 'h-3.5 w-3.5'} /> {favorite ? 'Favourited' : 'Add to favourites'}
      </ActionButton>
      <Feedback message={feedback} />
    </div>
  );
}

/* ------------------------ Customer-safe order description ------------------ */

export function AdminOrderDescriptionForm({ orderId, initialDescription }: { orderId: string; initialDescription: string }) {
  const { busy, feedback, run } = useAdminAction();
  const [draft, setDraft] = useState(initialDescription);
  const [confirmed, setConfirmed] = useState(false);
  const before = initialDescription.trim() || '(no description yet)';
  const after = draft.trim() || '(empty — clears the description)';
  const unchanged = draft.trim() === initialDescription.trim();
  return (
    <section className="card-base p-5 sm:p-6">
      <h2 className="font-display text-base font-bold text-ink">Customer-safe order description</h2>
      <p className="mt-1 text-xs leading-relaxed text-muted">Shown read-only to the customer on their order queue. Maximum 500 characters. Do not include internal supplier, panel or infrastructure details.</p>
      <label className="mt-3 block text-[11px] font-bold text-ink" htmlFor="customer-description">Description</label>
      <textarea id="customer-description" className="input-base mt-1 min-h-[96px] py-2.5 text-sm" maxLength={500} value={draft} onChange={(event) => { setDraft(event.target.value); setConfirmed(false); }} placeholder="Your server is being set up. Our team will update this note as provisioning progresses." />
      <div className="mt-1 flex items-center justify-between text-[11px] text-muted"><span>Customer-safe wording only.</span><span>{draft.length}/500</span></div>
      <div className="mt-3 grid gap-3 sm:grid-cols-2">
        <div className="rounded-xl border border-line bg-elevated/40 p-3"><p className="text-[10px] font-bold uppercase tracking-wider text-muted">Before</p><p className="mt-1 whitespace-pre-wrap text-xs leading-relaxed text-ink">{before}</p></div>
        <div className="rounded-xl border border-brand/30 bg-brand-soft/30 p-3"><p className="text-[10px] font-bold uppercase tracking-wider text-muted">After</p><p className="mt-1 whitespace-pre-wrap text-xs leading-relaxed text-ink">{after}</p></div>
      </div>
      <label className="mt-3 flex items-center gap-2 text-xs font-semibold text-ink"><input type="checkbox" checked={confirmed} disabled={unchanged} onChange={(event) => setConfirmed(event.target.checked)} className="h-4 w-4" /> I confirm this description is customer-safe and should replace the current one.</label>
      <div className="mt-3">
        <ActionButton
          size="md"
          variant="primary"
          busy={busy === 'description'}
          disabled={!confirmed || unchanged}
          onClick={() => run('description', async () => { await adminApi(`orders/${orderId}/description`, 'POST', { description: draft.trim(), confirm: true }); setConfirmed(false); return 'Customer-safe description saved.'; })}
        >
          <Save className="h-4 w-4" /> {busy === 'description' ? 'Saving…' : 'Apply description'}
        </ActionButton>
      </div>
      <Feedback message={feedback} />
    </section>
  );
}

/* ----------------------------- Ticket controls ---------------------------- */

export function AdminTicketPanel({
  ticketId,
  status,
  priority,
  assignedToId,
  staff,
}: {
  ticketId: string;
  status: string;
  priority: string;
  assignedToId: string | null;
  staff: { id: string; name: string; role: string }[];
}) {
  const { busy, feedback, run } = useAdminAction();
  const [form, setForm] = useState({ status, priority, assignedToId: assignedToId ?? '', reply: '', isInternal: false });
  const [file, setFile] = useState<File | null>(null);

  const readFile = async (): Promise<{ name: string; mime: string; dataBase64: string } | undefined> => {
    if (!file) return undefined;
    if (file.size > 2 * 1024 * 1024) throw new Error('Attachment is too large. Maximum size is 2 MB.');
    const dataUrl = await new Promise<string>((resolve, reject) => {
      const reader = new FileReader();
      reader.onload = () => resolve(String(reader.result));
      reader.onerror = () => reject(new Error('Could not read the selected file.'));
      reader.readAsDataURL(file);
    });
    return { name: file.name, mime: file.type, dataBase64: dataUrl.split(',')[1] ?? '' };
  };

  return (
    <div className="space-y-5">
      <div className="card-base p-5">
        <h2 className="font-display text-base font-bold text-ink">Ticket controls</h2>
        <div className="mt-3 grid gap-3 sm:grid-cols-3">
          <div>
            <label className="mb-1 block text-[11px] font-bold text-ink" htmlFor="ticket-status">Status</label>
            <select id="ticket-status" className="input-base h-10 text-xs" value={form.status} onChange={(event) => setForm({ ...form, status: event.target.value })}>
              {['OPEN', 'PENDING', 'ANSWERED', 'CLOSED'].map((value) => <option key={value} value={value}>{value.charAt(0) + value.slice(1).toLowerCase()}</option>)}
            </select>
          </div>
          <div>
            <label className="mb-1 block text-[11px] font-bold text-ink" htmlFor="ticket-priority">Priority</label>
            <select id="ticket-priority" className="input-base h-10 text-xs" value={form.priority} onChange={(event) => setForm({ ...form, priority: event.target.value })}>
              {['LOW', 'MEDIUM', 'HIGH', 'URGENT'].map((value) => <option key={value} value={value}>{value.charAt(0) + value.slice(1).toLowerCase()}</option>)}
            </select>
          </div>
          <div>
            <label className="mb-1 block text-[11px] font-bold text-ink" htmlFor="ticket-assignee">Assigned staff</label>
            <select id="ticket-assignee" className="input-base h-10 text-xs" value={form.assignedToId} onChange={(event) => setForm({ ...form, assignedToId: event.target.value })}>
              <option value="">Unassigned</option>
              {staff.map((member) => <option key={member.id} value={member.id}>{member.name} · {member.role}</option>)}
            </select>
          </div>
        </div>
        <div className="mt-3">
          <Button
            type="button"
            size="sm"
            variant="secondary"
            disabled={busy !== null}
            onClick={() =>
              run('save', async () => {
                await adminApi(`tickets/${ticketId}`, 'PATCH', { status: form.status, priority: form.priority, assignedToId: form.assignedToId || null });
                return 'Ticket updated.';
              })
            }
          >
            {busy === 'save' ? 'Saving…' : 'Save ticket settings'}
          </Button>
        </div>
      </div>

      <form
        className="card-base p-5"
        onSubmit={(event) => {
          event.preventDefault();
          if (form.reply.trim().length < 2) return;
          void run('reply', async () => {
            const attachment = await readFile();
            const result = await adminApi<{ internal: boolean }>(`tickets/${ticketId}/reply`, 'POST', { message: form.reply.trim(), isInternal: form.isInternal, attachment });
            setForm((current) => ({ ...current, reply: '', isInternal: false, status: current.isInternal ? current.status : 'ANSWERED' }));
            setFile(null);
            return result.internal ? 'Internal note saved. The customer cannot see it.' : 'Reply sent. The customer was notified by notification and email where configured.';
          });
        }}
      >
        <label className="mb-1.5 block text-xs font-bold text-ink" htmlFor="staff-reply">{form.isInternal ? 'Internal note (staff only)' : 'Reply as support staff'}</label>
        <textarea id="staff-reply" className="input-base min-h-[130px] resize-y py-3 text-sm" value={form.reply} onChange={(event) => setForm({ ...form, reply: event.target.value })} placeholder={form.isInternal ? 'Add an internal note for the team…' : 'Write a clear reply for the customer…'} maxLength={5000} />
        <div className="mt-3">
          <label htmlFor="staff-reply-file" className="mb-1.5 block text-xs font-bold text-ink">Attachment (optional, max 2 MB)</label>
          <input id="staff-reply-file" type="file" accept="image/png,image/jpeg,image/webp,image/gif,application/pdf,text/plain,text/csv,application/zip" onChange={(event) => setFile(event.target.files?.[0] ?? null)} className="block w-full cursor-pointer rounded-xl border border-line bg-elevated/40 px-3 py-2 text-xs text-muted file:mr-3 file:rounded-lg file:border-0 file:bg-brand-soft file:px-2.5 file:py-1.5 file:text-xs file:font-bold file:text-brand" />
        </div>
        <label className="mt-3 flex cursor-pointer items-center gap-2 text-xs font-bold text-ink">
          <input type="checkbox" checked={form.isInternal} onChange={(event) => setForm({ ...form, isInternal: event.target.checked })} className="h-4 w-4 accent-[#64E83D]" />
          Internal note — hidden from the customer and does not notify them
        </label>
        <div className="mt-3 flex flex-wrap items-center gap-2">
          <Button type="submit" size="md" disabled={busy !== null || form.reply.trim().length < 2}>{busy === 'reply' ? 'Sending…' : 'Send reply'}</Button>
          <span className="text-[11px] text-muted">A customer reply sets the ticket to Answered and assigns it to you if it was unassigned.</span>
        </div>
      </form>
      <Feedback message={feedback} />
    </div>
  );
}

export { Send, Wallet, RotateCcw };
