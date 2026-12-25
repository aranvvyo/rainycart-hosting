'use client';

import { useState } from 'react';
import { Bitcoin, CreditCard, Info, Loader2, Wallet } from 'lucide-react';
import { Button } from '@/components/ui';
import { CURRENCIES, type CurrencyCode } from '@/lib/constants';
import { formatMoney, roundMoney } from '@/lib/format';

export function WalletTopupClient({ currency, rate, famgateway, nowpayments }: { currency: CurrencyCode; rate: number; famgateway: boolean; nowpayments: boolean }) {
  const [amount, setAmount] = useState('10');
  const [gateway, setGateway] = useState<'famgateway' | 'nowpayments'>(famgateway ? 'famgateway' : 'nowpayments');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const amountUsd = Number(amount);
  const valid = Number.isFinite(amountUsd) && amountUsd >= 1 && amountUsd <= 100000;
  const displayAmount = valid ? formatMoney(roundMoney(amountUsd * rate), currency) : '—';

  const start = async () => {
    if (!valid || busy) return;
    setBusy(true);
    setError(null);
    try {
      const response = await fetch('/api/wallet/topup', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ amountUsd: roundMoney(amountUsd), currency, gateway, idempotencyKey: `${Date.now()}-${Math.random().toString(36).slice(2, 10)}` }),
      });
      const body = await response.json().catch(() => null);
      if (!response.ok || !body?.ok) throw new Error(body?.error || 'Could not start the top-up.');
      const instructions = body.data.instructions as { checkoutUrl: string | null; alreadyPaid?: boolean };
      if (instructions.checkoutUrl) {
        window.location.href = instructions.checkoutUrl;
      } else {
        throw new Error('The payment provider did not return a checkout link. Check the gateway configuration in Admin → Payment Gateways.');
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not start the top-up.');
      setBusy(false);
    }
  };

  return (
    <div className="card-base p-5 sm:p-6">
      <h2 className="flex items-center gap-2 font-display text-base font-bold text-ink"><Wallet className="h-4 w-4 text-brand" /> Add funds</h2>
      <p className="mt-1.5 text-xs leading-relaxed text-muted">Wallet funds are stored in USD and can pay for new orders and renewals instantly. Top-ups are credited only after the provider confirms payment.</p>

      <div className="mt-5">
        <label htmlFor="topup-amount" className="mb-1.5 block text-xs font-bold text-ink">Amount (USD)</label>
        <div className="flex flex-wrap gap-2">
          <div className="relative flex-1">
            <span className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-sm font-bold text-muted">$</span>
            <input id="topup-amount" type="number" min={1} max={100000} step="0.01" value={amount} onChange={(event) => setAmount(event.target.value)} className="input-base pl-7" inputMode="decimal" />
          </div>
          {[5, 10, 25, 50, 100].map((preset) => (
            <button key={preset} type="button" onClick={() => setAmount(String(preset))} className="h-10 rounded-xl border border-line bg-elevated/50 px-3 text-xs font-bold text-muted transition hover:border-brand/40 hover:text-ink">${preset}</button>
          ))}
        </div>
        <p className="mt-2 text-xs text-muted">You will pay <strong className="text-ink">{displayAmount}</strong> in {CURRENCIES[currency].name}. Display currency: {currency}.</p>
      </div>

      <div className="mt-5">
        <span className="mb-1.5 block text-xs font-bold text-ink">Payment method</span>
        <div className="grid gap-2 sm:grid-cols-2">
          <button type="button" onClick={() => setGateway('famgateway')} disabled={!famgateway} className={`flex items-start gap-3 rounded-xl border p-3.5 text-left transition ${gateway === 'famgateway' ? 'border-brand bg-brand-soft/50' : 'border-line bg-elevated/40 hover:border-brand/40'} disabled:cursor-not-allowed disabled:opacity-50`}>
            <CreditCard className={`mt-0.5 h-4 w-4 ${gateway === 'famgateway' ? 'text-brand' : 'text-muted'}`} />
            <span><span className="block text-sm font-bold text-ink">UPI · FamGateway</span><span className="mt-0.5 block text-[11px] text-muted">{famgateway ? 'Settles in INR. UPI QR and checkout link.' : 'Not enabled by the store yet.'}</span></span>
          </button>
          <button type="button" onClick={() => setGateway('nowpayments')} disabled={!nowpayments} className={`flex items-start gap-3 rounded-xl border p-3.5 text-left transition ${gateway === 'nowpayments' ? 'border-brand bg-brand-soft/50' : 'border-line bg-elevated/40 hover:border-brand/40'} disabled:cursor-not-allowed disabled:opacity-50`}>
            <Bitcoin className={`mt-0.5 h-4 w-4 ${gateway === 'nowpayments' ? 'text-brand' : 'text-muted'}`} />
            <span><span className="block text-sm font-bold text-ink">Cryptocurrency · NOWPayments</span><span className="mt-0.5 block text-[11px] text-muted">{nowpayments ? 'Settles in USD. Hosted crypto invoice.' : 'Not enabled by the store yet.'}</span></span>
          </button>
        </div>
      </div>

      <div className="mt-4 flex items-start gap-2 rounded-xl border border-line bg-elevated/40 px-3.5 py-2.5 text-[11px] leading-relaxed text-muted">
        <Info className="mt-0.5 h-3.5 w-3.5 shrink-0 text-brand" />
        {gateway === 'famgateway' ? 'FamGateway settles in INR. Your order keeps its display currency; the INR amount is fixed when the payment session is created.' : 'NOWPayments settles the USD value of this top-up. Your order keeps its display currency.'}
      </div>

      {error && <p className="mt-3 rounded-lg border border-danger/30 bg-danger/10 px-3 py-2 text-xs font-semibold text-danger" role="alert">{error}</p>}

      <Button type="button" size="lg" className="mt-4 w-full sm:w-auto" onClick={() => void start()} disabled={!valid || busy || (!famgateway && !nowpayments)}>
        {busy ? <Loader2 className="h-4 w-4 animate-spin" /> : <Wallet className="h-4 w-4" />}
        {busy ? 'Starting secure checkout…' : `Add ${valid ? formatMoney(roundMoney(amountUsd), 'USD') : 'funds'} to wallet`}
      </Button>
      {!famgateway && !nowpayments && <p className="mt-2 text-xs text-warning">No top-up gateway is enabled yet. Ask an administrator to configure FamGateway or NOWPayments.</p>}
    </div>
  );
}
