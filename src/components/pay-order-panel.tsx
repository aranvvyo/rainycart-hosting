'use client';

import { useRouter } from 'next/navigation';
import { useState } from 'react';
import { Bitcoin, CheckCircle2, CreditCard, ExternalLink, Loader2, Wallet } from 'lucide-react';
import { Button } from '@/components/ui';
import { PAYMENT_STATUS_LABELS } from '@/lib/constants';
import { cn } from '@/lib/utils';

interface Instructions {
  alreadyPaid?: boolean;
  gateway: string;
  checkoutUrl: string | null;
  qrUrl: string | null;
  upiIntent: string | null;
  status: string;
  settlementCurrency: string;
  settlementAmount: number;
  expiresAt: string | null;
  orderStatus: string;
}

export function PayOrderPanel({ orderId, gateways, small = false }: { orderId: string; gateways: { famgateway: boolean; nowpayments: boolean }; small?: boolean }) {
  const router = useRouter();
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [instructions, setInstructions] = useState<Instructions | null>(null);

  const pay = async (gateway: 'wallet' | 'famgateway' | 'nowpayments') => {
    setBusy(gateway);
    setError(null);
    setInstructions(null);
    try {
      const response = await fetch(`/api/orders/${orderId}/pay`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ gateway }) });
      const body = await response.json().catch(() => null);
      if (!response.ok || !body?.ok) throw new Error(body?.error || 'Could not start the payment.');
      const data = body.data as Instructions;
      if (gateway === 'wallet' || data.alreadyPaid) {
        router.push(`/checkout/success?order=${orderId}`);
        router.refresh();
        return;
      }
      if (data.checkoutUrl) {
        window.location.href = data.checkoutUrl;
        return;
      }
      setInstructions(data);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not start the payment.');
    } finally {
      setBusy(null);
    }
  };

  return (
    <div>
      <div className={cn('flex flex-wrap gap-2', small ? '' : 'sm:flex-col sm:items-stretch')}>
        <Button type="button" size="sm" onClick={() => void pay('wallet')} disabled={busy !== null}>
          {busy === 'wallet' ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Wallet className="h-3.5 w-3.5" />} Pay with wallet
        </Button>
        <Button type="button" size="sm" variant="secondary" onClick={() => void pay('famgateway')} disabled={busy !== null || !gateways.famgateway} title={gateways.famgateway ? 'Pay in INR via UPI' : 'FamGateway is not enabled. Ask an administrator to configure it.'}>
          {busy === 'famgateway' ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <CreditCard className="h-3.5 w-3.5" />} UPI (FamGateway){!gateways.famgateway && ' · off'}
        </Button>
        <Button type="button" size="sm" variant="secondary" onClick={() => void pay('nowpayments')} disabled={busy !== null || !gateways.nowpayments} title={gateways.nowpayments ? 'Pay with cryptocurrency' : 'NOWPayments is not enabled. Ask an administrator to configure it.'}>
          {busy === 'nowpayments' ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Bitcoin className="h-3.5 w-3.5" />} Crypto (NOWPayments){!gateways.nowpayments && ' · off'}
        </Button>
      </div>
      {error && <p className="mt-2.5 rounded-lg border border-danger/30 bg-danger/10 px-3 py-2 text-xs font-semibold text-danger" role="alert">{error}</p>}
      {instructions && (
        <div className="mt-3 space-y-2 rounded-xl border border-brand/25 bg-brand-soft/40 p-3 text-xs">
          <p className="flex items-center gap-1.5 font-bold text-ink"><CheckCircle2 className="h-3.5 w-3.5 text-brand" /> Payment session created <span className="rounded-full border border-line bg-card px-2 py-0.5 text-[10px] font-bold uppercase tracking-wider text-muted">{PAYMENT_STATUS_LABELS[instructions.status] ?? instructions.status}</span></p>
          <p className="text-muted">Settle <strong className="text-ink">{instructions.settlementAmount.toFixed(2)} {instructions.settlementCurrency}</strong>. The service activates only after the provider confirms payment on our server.</p>
          <div className="flex flex-wrap gap-2">
            {instructions.checkoutUrl && <a className="inline-flex items-center gap-1 font-bold text-brand hover:underline" href={instructions.checkoutUrl} target="_blank" rel="noreferrer">Open checkout <ExternalLink className="h-3 w-3" /></a>}
            {instructions.qrUrl && <a className="inline-flex items-center gap-1 font-bold text-brand hover:underline" href={instructions.qrUrl} target="_blank" rel="noreferrer">Open QR image <ExternalLink className="h-3 w-3" /></a>}
            {instructions.upiIntent && <span className="break-all font-mono text-[10px] text-muted">{instructions.upiIntent}</span>}
          </div>
        </div>
      )}
    </div>
  );
}
