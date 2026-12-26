'use client';

import { useState, type FormEvent } from 'react';
import { Undo2, Loader2 } from 'lucide-react';
import { Button } from '@/components/ui';

export function RefundRequestButton({ orderId, maxAmountUsd }: { orderId: string; maxAmountUsd: number }) {
  const [open, setOpen] = useState(false);
  const [amount, setAmount] = useState(maxAmountUsd.toFixed(2));
  const [reason, setReason] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [done, setDone] = useState<string | null>(null);

  const submit = async (event: FormEvent) => {
    event.preventDefault();
    setBusy(true);
    setError(null);
    try {
      const response = await fetch(`/api/orders/${orderId}/refund-request`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ reason: reason.trim(), amountUsd: Number(amount) }),
      });
      const body = await response.json().catch(() => null);
      if (!response.ok || !body?.ok) {
        setError(body?.error || 'Could not submit the refund request.');
        return;
      }
      setDone(body.data.refundNumber);
    } catch {
      setError('Could not reach the server. Try again.');
    } finally {
      setBusy(false);
    }
  };

  if (done) {
    return <p className="rounded-xl border border-brand/30 bg-brand-soft px-3.5 py-3 text-xs font-semibold text-ink">Refund request <span className="font-mono">{done}</span> was submitted. Billing will review it.</p>;
  }

  if (!open) {
    return (
      <Button type="button" variant="secondary" size="md" onClick={() => setOpen(true)}>
        <Undo2 className="h-4 w-4" /> Request a refund
      </Button>
    );
  }

  return (
    <form onSubmit={submit} className="rounded-2xl border border-line bg-card p-4 sm:p-5">
      <p className="text-sm font-bold text-ink">Request a refund for this order</p>
      <p className="mt-1 text-xs leading-relaxed text-muted">You can request up to ${maxAmountUsd.toFixed(2)} USD. Approved refunds go to your Swappy wallet after billing review.</p>
      <div className="mt-4 grid gap-3 sm:grid-cols-[140px_1fr]">
        <div>
          <label htmlFor="refund-amount" className="mb-1 block text-[11px] font-bold text-ink">Amount (USD)</label>
          <input id="refund-amount" type="number" min="0.01" max={maxAmountUsd} step="0.01" className="input-base h-10 text-sm" value={amount} onChange={(event) => setAmount(event.target.value)} required disabled={busy} />
        </div>
        <div>
          <label htmlFor="refund-reason" className="mb-1 block text-[11px] font-bold text-ink">Reason</label>
          <input id="refund-reason" className="input-base h-10 text-sm" value={reason} onChange={(event) => setReason(event.target.value)} placeholder="Explain why you need this refund" minLength={5} maxLength={1000} required disabled={busy} />
        </div>
      </div>
      {error && <p role="alert" className="mt-3 rounded-xl border border-danger/30 bg-danger/10 px-3.5 py-2.5 text-xs font-semibold text-danger">{error}</p>}
      <div className="mt-4 flex flex-wrap gap-2">
        <Button type="submit" size="md" disabled={busy || reason.trim().length < 5}>{busy ? <Loader2 className="h-4 w-4 animate-spin" /> : <Undo2 className="h-4 w-4" />} {busy ? 'Submitting…' : 'Submit refund request'}</Button>
        <Button type="button" variant="ghost" size="md" onClick={() => setOpen(false)} disabled={busy}>Cancel</Button>
      </div>
    </form>
  );
}
