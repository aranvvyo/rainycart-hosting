'use client';

import { useState } from 'react';
import Link from 'next/link';
import { ArrowUpRight, Ban, Check, CircleCheck, Pause, Play, Plus, Search, Trash2, Wallet, X } from 'lucide-react';
import { Badge, Button } from '@/components/ui';
import { ActionButton, Feedback, adminApi, useAdminAction } from '@/components/admin/admin-kit';
import { ConfirmDialog, ErrorAlert } from '@/components/soulixer/ui';

export interface AdminSoulixerProps {
  services: Array<{ id: number; name: string | null; product: string | null; status: string; expires_at: string | null }>;
  servicesError: string | null;
  assignments: Array<{ id: string; serviceId: number; name: string; status: string; userId: string; user: { name: string; email: string } }>;
  requests: Array<{ id: string; serviceName: string; note: string | null; status: string; createdAt: string; user: { name: string; email: string } }>;
  customers: Array<{ id: string; name: string; email: string; status: string; roleKey: string; walletUsd: number }>;
  orders: Array<{ id: string; orderNumber: string; status: string; total: number; currency: string; user: { name: string; email: string } }>;
  isOwner: boolean;
  query: string;
}

export function AdminSoulixerPanel(props: AdminSoulixerProps) {
  const { busy, feedback, run } = useAdminAction();
  const [assignForm, setAssignForm] = useState({ serviceId: '', customerEmail: '' });
  const [confirmRemove, setConfirmRemove] = useState<AdminSoulixerProps['assignments'][number] | null>(null);

  return (
    <div className="space-y-6">
      <Feedback message={feedback} />

      {/* Available Soulixer services from the server-side API */}
      <section className="card-base p-5">
        <div className="mb-3 flex flex-wrap items-start justify-between gap-2">
          <div>
            <h2 className="font-display text-base font-bold text-ink">Soulixer account services</h2>
            <p className="mt-1 text-xs text-muted">Live list from the Soulixer reseller account. These services can be assigned to Swappy customers below.</p>
          </div>
        </div>
        {props.servicesError ? (
          <ErrorAlert message={props.servicesError} />
        ) : props.services.length === 0 ? (
          <p className="rounded-xl border border-dashed border-line bg-elevated/30 px-4 py-5 text-center text-sm text-muted">The Soulixer account has no purchased services right now.</p>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full min-w-[560px] text-left text-xs">
              <thead><tr className="border-b border-line text-[10px] font-bold uppercase tracking-wider text-muted"><th className="py-2 pr-3">ID</th><th className="py-2 pr-3">Name</th><th className="py-2 pr-3">Product</th><th className="py-2 pr-3">Status</th><th className="py-2 pr-3">Expires</th><th className="py-2 text-right">Use</th></tr></thead>
              <tbody className="divide-y divide-line">
                {props.services.map((service) => (
                  <tr key={service.id}>
                    <td className="py-2.5 pr-3 font-mono font-bold text-ink">#{service.id}</td>
                    <td className="py-2.5 pr-3 font-semibold text-ink">{service.name ?? 'Unnamed service'}</td>
                    <td className="py-2.5 pr-3 text-muted">{service.product ?? '—'}</td>
                    <td className="py-2.5 pr-3"><Badge variant={service.status === 'active' ? 'success' : 'warning'}>{service.status}</Badge></td>
                    <td className="py-2.5 pr-3 text-muted">{service.expires_at ? new Date(service.expires_at).toLocaleDateString() : '—'}</td>
                    <td className="py-2.5 text-right"><Button type="button" size="sm" variant="secondary" onClick={() => setAssignForm({ ...assignForm, serviceId: String(service.id) })}>Use</Button></td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>

      {/* Assign a service to a customer */}
      <section className="card-base p-5">
        <h2 className="font-display text-base font-bold text-ink">Assign a service to a customer</h2>
        <p className="mt-1 text-xs leading-relaxed text-muted">The assignment lives in the Swappy database. The customer sees and controls the service only while the assignment is active. The service is verified with Soulixer before it is saved.</p>
        <form
          className="mt-3 grid gap-3 sm:grid-cols-[160px_1fr_auto] sm:items-end"
          onSubmit={(event) => {
            event.preventDefault();
            void run('assign', async () => {
              const serviceId = Number(assignForm.serviceId);
              if (!Number.isInteger(serviceId) || serviceId <= 0) throw new Error('Enter a numeric Soulixer service ID.');
              await adminApi('soulixer/assignments/create', 'POST', { serviceId, customerEmail: assignForm.customerEmail.trim().toLowerCase() });
              setAssignForm({ serviceId: '', customerEmail: '' });
              return 'Service assigned to the customer.';
            });
          }}
        >
          <div><label htmlFor="assign-service" className="mb-1 block text-[11px] font-bold text-ink">Soulixer service ID</label><input id="assign-service" className="input-base h-10 font-mono text-sm" value={assignForm.serviceId} onChange={(event) => setAssignForm({ ...assignForm, serviceId: event.target.value })} placeholder="123" inputMode="numeric" required /></div>
          <div><label htmlFor="assign-email" className="mb-1 block text-[11px] font-bold text-ink">Customer email</label><input id="assign-email" type="email" className="input-base h-10 text-sm" value={assignForm.customerEmail} onChange={(event) => setAssignForm({ ...assignForm, customerEmail: event.target.value })} placeholder="customer@example.com" required /></div>
          <Button type="submit" size="md" disabled={busy !== null}><Plus className="h-4 w-4" aria-hidden="true" /> {busy === 'assign' ? 'Assigning…' : 'Assign service'}</Button>
        </form>
      </section>

      {/* Current assignments */}
      <section className="card-base overflow-hidden">
        <div className="border-b border-line px-5 py-4">
          <h2 className="font-display text-base font-bold text-ink">Customer assignments</h2>
          <p className="mt-1 text-xs text-muted">Pausing or removing an assignment blocks the customer from the service immediately. Rows are kept for history; nothing is deleted.</p>
        </div>
        {props.assignments.length === 0 ? (
          <p className="px-5 py-6 text-xs text-muted">No services are assigned to customers yet.</p>
        ) : (
          <div className="divide-y divide-line">
            {props.assignments.map((assignment) => (
              <div key={assignment.id} className="flex flex-wrap items-center justify-between gap-3 px-5 py-3.5">
                <div className="min-w-0">
                  <p className="flex flex-wrap items-center gap-2 text-sm font-bold text-ink">{assignment.name} <span className="font-mono text-[11px] font-normal text-muted">#{assignment.serviceId}</span> <Badge variant={assignment.status === 'ACTIVE' ? 'success' : assignment.status === 'PAUSED' ? 'warning' : 'neutral'}>{assignment.status}</Badge></p>
                  <p className="mt-0.5 text-[11px] text-muted">{assignment.user.name} · {assignment.user.email}</p>
                </div>
                <div className="flex flex-wrap gap-2">
                  {props.isOwner && assignment.status !== 'REVOKED' && (
                    <Link href={`/dashboard/services/${assignment.serviceId}`} className="inline-flex h-8 items-center gap-1.5 rounded-lg border border-line bg-card px-3 text-xs font-bold text-ink transition hover:border-brand/40">
                      Open <ArrowUpRight className="h-3.5 w-3.5" aria-hidden="true" />
                    </Link>
                  )}
                  {assignment.status === 'ACTIVE' && (
                    <ActionButton size="sm" variant="secondary" busy={busy === `pause:${assignment.id}`} onClick={() => run(`pause:${assignment.id}`, async () => { await adminApi(`soulixer/assignments/${assignment.id}/pause`, 'POST', { reason: null }); return 'Assignment paused. The customer can no longer open the service.'; })}>
                      <Pause className="h-3.5 w-3.5" aria-hidden="true" /> Pause
                    </ActionButton>
                  )}
                  {assignment.status === 'PAUSED' && (
                    <ActionButton size="sm" variant="secondary" busy={busy === `resume:${assignment.id}`} onClick={() => run(`resume:${assignment.id}`, async () => { await adminApi(`soulixer/assignments/${assignment.id}/resume`, 'POST', { reason: null }); return 'Assignment resumed.'; })}>
                      <Play className="h-3.5 w-3.5" aria-hidden="true" /> Resume
                    </ActionButton>
                  )}
                  {assignment.status !== 'REVOKED' && (
                    <Button type="button" size="sm" variant="danger" onClick={() => setConfirmRemove(assignment)} disabled={busy !== null}><Trash2 className="h-3.5 w-3.5" aria-hidden="true" /> Remove access</Button>
                  )}
                </div>
              </div>
            ))}
          </div>
        )}
      </section>

      {/* Order requests */}
      <section className="card-base overflow-hidden">
        <div className="border-b border-line px-5 py-4">
          <h2 className="font-display text-base font-bold text-ink">Order requests</h2>
          <p className="mt-1 text-xs text-muted">Customer requests for Soulixer services. Accepting or denying sends a notification to the customer.</p>
        </div>
        {props.requests.length === 0 ? (
          <p className="px-5 py-6 text-xs text-muted">No pending order requests.</p>
        ) : (
          <div className="divide-y divide-line">
            {props.requests.map((request) => (
              <div key={request.id} className="flex flex-wrap items-center justify-between gap-3 px-5 py-3.5">
                <div className="min-w-0">
                  <p className="text-sm font-bold text-ink">{request.serviceName}</p>
                  <p className="mt-0.5 text-[11px] text-muted">{request.user.name} · {request.user.email} · {new Date(request.createdAt).toLocaleString()}</p>
                  {request.note && <p className="mt-1 text-xs text-muted">“{request.note}”</p>}
                </div>
                <div className="flex flex-wrap gap-2">
                  <ActionButton size="sm" variant="primary" busy={busy === `accept:${request.id}`} onClick={() => run(`accept:${request.id}`, async () => { await adminApi(`soulixer/order-requests/${request.id}/accept`, 'POST', { note: null }); return 'Order request accepted.'; })}>
                    <Check className="h-3.5 w-3.5" aria-hidden="true" /> Accept
                  </ActionButton>
                  <ActionButton size="sm" variant="danger" busy={busy === `deny:${request.id}`} confirmText="Deny this order request and notify the customer?" onClick={() => run(`deny:${request.id}`, async () => { await adminApi(`soulixer/order-requests/${request.id}/deny`, 'POST', { note: null }); return 'Order request denied.'; })}>
                    <X className="h-3.5 w-3.5" aria-hidden="true" /> Deny
                  </ActionButton>
                </div>
              </div>
            ))}
          </div>
        )}
      </section>

      {/* Customers: balances, suspend, unsuspend */}
      <section className="card-base overflow-hidden">
        <div className="border-b border-line px-5 py-4">
          <h2 className="font-display text-base font-bold text-ink">Customers</h2>
          <p className="mt-1 text-xs leading-relaxed text-muted">Add or remove balance through the wallet ledger with a reason and an idempotency key. Suspend blocks sign-in and ends sessions. Covers the Swappy customer records.</p>
          <form className="mt-3 flex max-w-lg items-center gap-2" action="/admin/soulixer" method="get">
            <div className="relative flex-1"><Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted" aria-hidden="true" /><label htmlFor="soulixer-customer-search" className="sr-only">Search customers</label><input id="soulixer-customer-search" name="q" defaultValue={props.query} className="input-base h-10 pl-9" placeholder="Search by name or email" /></div>
            <button type="submit" className="inline-flex h-10 items-center rounded-xl bg-brand px-4 text-xs font-bold text-brand-ink transition hover:bg-brand-strong focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand/50">Search</button>
          </form>
        </div>
        {props.customers.length === 0 ? (
          <p className="px-5 py-6 text-xs text-muted">No customers match this view.</p>
        ) : (
          <div className="divide-y divide-line">
            {props.customers.map((customer) => <CustomerRow key={customer.id} customer={customer} />)}
          </div>
        )}
      </section>

      {/* Cancellable orders */}
      <section className="card-base overflow-hidden">
        <div className="border-b border-line px-5 py-4">
          <h2 className="font-display text-base font-bold text-ink">Cancellable orders</h2>
          <p className="mt-1 text-xs text-muted">Unpaid or failed orders can be cancelled here. Paid orders use the refund and order screens.</p>
        </div>
        {props.orders.length === 0 ? (
          <p className="px-5 py-6 text-xs text-muted">No unpaid orders to cancel.</p>
        ) : (
          <div className="divide-y divide-line">
            {props.orders.map((order) => <OrderRow key={order.id} order={order} />)}
          </div>
        )}
      </section>

      {confirmRemove && (
        <ConfirmDialog
          title="Remove customer access"
          message={<p>Remove access for <span className="font-bold text-ink">{confirmRemove.user.email}</span> from <span className="font-bold text-ink">{confirmRemove.name}</span>? The row is kept with status REVOKED and the customer loses access immediately.</p>}
          confirmLabel="Remove access"
          busy={busy === 'remove'}
          onClose={() => setConfirmRemove(null)}
          onConfirm={() => {
            const target = confirmRemove;
            void run('remove', async () => {
              await adminApi(`soulixer/assignments/${target.id}/remove`, 'POST', { reason: null });
              setConfirmRemove(null);
              return 'Customer access removed.';
            });
          }}
        />
      )}
    </div>
  );
}

function CustomerRow({ customer }: { customer: AdminSoulixerProps['customers'][number] }) {
  const { busy, feedback, run } = useAdminAction();
  const [amount, setAmount] = useState('');
  const [reason, setReason] = useState('');
  const parsedAmount = Number(amount);
  const valid = Number.isFinite(parsedAmount) && parsedAmount > 0 && reason.trim().length >= 3;

  const adjust = (direction: 'add' | 'remove') => {
    const key = typeof crypto !== 'undefined' && 'randomUUID' in crypto ? crypto.randomUUID() : `${Date.now()}-${Math.random().toString(36).slice(2, 12)}`;
    void run(direction, async () => {
      const signed = direction === 'add' ? Math.round(parsedAmount * 100) / 100 : -Math.round(parsedAmount * 100) / 100;
      const result = await adminApi<{ balanceUsd: number; duplicate: boolean }>('soulixer/balance', 'POST', { userId: customer.id, amountUsd: signed, reason: reason.trim(), idempotencyKey: key });
      setAmount('');
      setReason('');
      return result.duplicate ? `This change was already applied. Balance stays $${result.balanceUsd.toFixed(2)}.` : `Balance is now $${result.balanceUsd.toFixed(2)}.`;
    });
  };

  return (
    <div className="px-5 py-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="min-w-0">
          <p className="flex flex-wrap items-center gap-2 text-sm font-bold text-ink">{customer.name} <Badge variant={customer.status === 'ACTIVE' ? 'success' : 'danger'}>{customer.status}</Badge>{customer.roleKey !== 'CUSTOMER' && <Badge variant="outline">{customer.roleKey}</Badge>}</p>
          <p className="mt-0.5 text-[11px] text-muted">{customer.email} · wallet ${customer.walletUsd.toFixed(2)}</p>
        </div>
        <div className="flex flex-wrap gap-2">
          {customer.roleKey !== 'SUPER_ADMIN' && (customer.status === 'ACTIVE' ? (
            <ActionButton size="sm" variant="danger" busy={busy === 'status'} confirmText={`Suspend ${customer.email} and sign out all of their sessions?`} onClick={() => run('status', async () => { await adminApi(`soulixer/customers/${customer.id}/suspend`, 'POST', { reason: null }); return `${customer.email} is suspended.`; })}>
              <Ban className="h-3.5 w-3.5" aria-hidden="true" /> Suspend
            </ActionButton>
          ) : (
            <ActionButton size="sm" variant="primary" busy={busy === 'status'} onClick={() => run('status', async () => { await adminApi(`soulixer/customers/${customer.id}/unsuspend`, 'POST', { reason: null }); return `${customer.email} is active again.`; })}>
              <CircleCheck className="h-3.5 w-3.5" aria-hidden="true" /> Unsuspend
            </ActionButton>
          ))}
        </div>
      </div>
      <form className="mt-3 grid gap-2 sm:grid-cols-[120px_1fr_auto_auto] sm:items-end" onSubmit={(event) => { event.preventDefault(); if (valid) adjust('add'); }}>
        <div><label htmlFor={`amt-${customer.id}`} className="mb-1 block text-[11px] font-bold text-ink">Amount (USD)</label><input id={`amt-${customer.id}`} className="input-base h-9 text-xs" inputMode="decimal" value={amount} onChange={(event) => setAmount(event.target.value)} placeholder="25.00" /></div>
        <div><label htmlFor={`reason-${customer.id}`} className="mb-1 block text-[11px] font-bold text-ink">Reason (required)</label><input id={`reason-${customer.id}`} className="input-base h-9 text-xs" value={reason} onChange={(event) => setReason(event.target.value)} placeholder="Goodwill credit, ticket #123" minLength={3} maxLength={200} /></div>
        <Button type="submit" size="sm" variant="secondary" disabled={!valid || busy !== null}><Wallet className="h-3.5 w-3.5" aria-hidden="true" /> {busy === 'add' ? 'Adding…' : 'Add balance'}</Button>
        <Button type="button" size="sm" variant="secondary" disabled={!valid || busy !== null} onClick={() => adjust('remove')}>{busy === 'remove' ? 'Removing…' : 'Remove balance'}</Button>
      </form>
      <Feedback message={feedback} />
    </div>
  );
}

function OrderRow({ order }: { order: AdminSoulixerProps['orders'][number] }) {
  const { busy, feedback, run } = useAdminAction();
  return (
    <div className="px-5 py-3.5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="min-w-0">
          <p className="font-mono text-xs font-bold text-ink">{order.orderNumber} <Badge variant={order.status === 'FAILED' ? 'danger' : 'warning'}>{order.status}</Badge></p>
          <p className="mt-0.5 text-[11px] text-muted">{order.user.name} · {order.user.email} · {order.currency} {order.total.toFixed(2)}</p>
        </div>
        <ActionButton size="sm" variant="danger" busy={busy === 'cancel'} confirmText={`Cancel order ${order.orderNumber}? Open invoices are voided and pending payments are closed.`} onClick={() => run('cancel', async () => { await adminApi(`orders/${order.id}/cancel`, 'POST', {}); return `Order ${order.orderNumber} cancelled.`; })}>
          <Ban className="h-3.5 w-3.5" aria-hidden="true" /> Cancel order
        </ActionButton>
      </div>
      <Feedback message={feedback} />
    </div>
  );
}
