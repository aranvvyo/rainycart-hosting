'use client';

import { useRouter } from 'next/navigation';
import { useCallback, useEffect, useState } from 'react';
import { Bitcoin, Check, CheckCircle2, Clock, Copy, CreditCard, ExternalLink, Loader2, RefreshCw, Smartphone, Volume2, VolumeX, Wallet } from 'lucide-react';
import { Button, buttonClass } from '@/components/ui';
import { PAYMENT_STATUS_LABELS, type CurrencyCode } from '@/lib/constants';
import { formatDateTime, formatMoney } from '@/lib/format';
import { PAYMENT_DETAILS_ID, useInvoicePaymentExperience } from '@/components/use-invoice-payment';
import { cn } from '@/lib/utils';

interface Instructions {
  alreadyPaid?: boolean;
  paymentId: string;
  orderId: string;
  orderNumber: string;
  invoiceId: string | null;
  invoiceNumber: string | null;
  gateway: string;
  checkoutUrl: string | null;
  qrUrl: string | null;
  upiIntent: string | null;
  paymentAddress: string | null;
  network: string | null;
  status: string;
  currency: CurrencyCode;
  amount: number;
  settlementCurrency: CurrencyCode;
  settlementAmount: number;
  expiresAt: string | null;
  orderStatus: string;
}

export function PayOrderPanel({
  orderId,
  gateways,
  small = false,
  invoiceNumber,
  productName,
  orderTotal,
  invoiceCurrency,
}: {
  orderId: string;
  gateways: { famgateway: boolean; nowpayments: boolean; maintenance?: { famgateway: string | null; nowpayments: string | null } };
  small?: boolean;
  invoiceNumber?: string | null;
  productName?: string | null;
  orderTotal?: number;
  invoiceCurrency?: CurrencyCode;
}) {
  const router = useRouter();
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [instructions, setInstructions] = useState<Instructions | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [checking, setChecking] = useState(false);
  const [copiedField, setCopiedField] = useState<'address' | 'amount' | null>(null);
  const [created, setCreated] = useState(false);
  const { soundEnabled, setSoundEnabled, highlight, soundBlocked } = useInvoicePaymentExperience({
    paymentId: created && instructions ? instructions.paymentId : null,
    active: created,
  });

  const terminal = Boolean(instructions && ['FAILED', 'EXPIRED', 'CANCELLED', 'UNDERPAID', 'REFUNDED'].includes(instructions.status));

  const pay = async (gateway: 'wallet' | 'famgateway' | 'nowpayments') => {
    setBusy(gateway);
    setError(null);
    setInstructions(null);
    setNotice(null);
    setCreated(false);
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
      setInstructions(data);
      setCreated(true);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not start the payment.');
    } finally {
      setBusy(null);
    }
  };

  const checkPayment = useCallback(async () => {
    if (!instructions) return;
    setChecking(true);
    try {
      const response = await fetch(`/api/orders/${instructions.orderId}/status`, { cache: 'no-store' });
      const body = await response.json().catch(() => null);
      if (!response.ok || !body?.ok) return;
      const data = body.data as { orderStatus: string; paymentStatus: string | null };
      setInstructions((current) => (current ? { ...current, status: data.paymentStatus ?? current.status, orderStatus: data.orderStatus } : current));
      if (['ACTIVE', 'PROVISIONING', 'PAID', 'SUSPENDED'].includes(data.orderStatus)) {
        router.push(`/checkout/success?order=${instructions.orderId}`);
        router.refresh();
      } else if (data.paymentStatus && ['FAILED', 'EXPIRED', 'CANCELLED', 'UNDERPAID', 'REFUNDED'].includes(data.paymentStatus)) {
        setNotice(`Payment is ${data.paymentStatus.toLowerCase()}. You can start a new payment attempt or choose another method.`);
      }
    } catch {
      /* keep existing state; the customer can check again */
    } finally {
      setChecking(false);
    }
  }, [instructions, router]);

  useEffect(() => {
    if (!instructions || terminal) return;
    if (['PAID', 'PROVISIONING', 'ACTIVE', 'SUSPENDED'].includes(instructions.orderStatus)) return;
    const timer = window.setInterval(() => void checkPayment(), 30000);
    return () => window.clearInterval(timer);
  }, [instructions, terminal, checkPayment]);

  const copy = async (field: 'address' | 'amount', value: string) => {
    try {
      await navigator.clipboard.writeText(value);
      setCopiedField(field);
      window.setTimeout(() => setCopiedField((current) => (current === field ? null : current)), 1800);
    } catch {
      /* clipboard unavailable; value remains visible */
    }
  };

  const isFam = instructions?.gateway === 'famgateway';
  const isCrypto = instructions?.gateway === 'nowpayments';

  return (
    <div>
      <div className={cn('flex flex-wrap gap-2', small ? '' : 'sm:flex-col sm:items-stretch')}>
        <Button type="button" size={small ? 'sm' : 'lg'} onClick={() => void pay('wallet')} disabled={busy !== null}>
          {busy === 'wallet' ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Wallet className="h-3.5 w-3.5" />} Pay with wallet
        </Button>
        <Button type="button" size={small ? 'sm' : 'lg'} variant="secondary" onClick={() => void pay('famgateway')} disabled={busy !== null || !gateways.famgateway} title={gateways.famgateway ? 'Pay in INR via UPI' : 'INR payments are unavailable right now.'}>
          {busy === 'famgateway' ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <CreditCard className="h-3.5 w-3.5" />} UPI · INR{!gateways.famgateway && ' · unavailable'}
        </Button>
        <Button type="button" size={small ? 'sm' : 'lg'} variant="secondary" onClick={() => void pay('nowpayments')} disabled={busy !== null || !gateways.nowpayments} title={gateways.nowpayments ? 'Pay with cryptocurrency' : 'Crypto payments are unavailable right now.'}>
          {busy === 'nowpayments' ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Bitcoin className="h-3.5 w-3.5" />} Crypto{!gateways.nowpayments && ' · unavailable'}
        </Button>
      </div>
      {gateways.maintenance?.famgateway && <p role="status" className="mt-2.5 rounded-xl border border-warning/30 bg-warning/10 px-3.5 py-2.5 text-xs leading-relaxed text-warning">{gateways.maintenance.famgateway}</p>}
      {gateways.maintenance?.nowpayments && <p role="status" className="mt-2.5 rounded-xl border border-warning/30 bg-warning/10 px-3.5 py-2.5 text-xs leading-relaxed text-warning">{gateways.maintenance.nowpayments}</p>}
      {error && <p className="mt-2.5 rounded-lg border border-danger/30 bg-danger/10 px-3 py-2 text-xs font-semibold text-danger" role="alert">{error}</p>}

      {instructions && (
        <section
          id={PAYMENT_DETAILS_ID}
          aria-label="Invoice payment details"
          className={cn('mt-4 scroll-mt-24 overflow-hidden rounded-2xl border border-line bg-card shadow-soft', highlight && 'payment-highlight')}
        >
          <div className="border-b border-line p-4 sm:p-5">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <CheckCircle2 className="h-4 w-4 text-brand" />
                <h3 className="font-display text-base font-bold text-ink">Invoice created — payment details</h3>
              </div>
              <button
                type="button"
                onClick={() => setSoundEnabled(!soundEnabled)}
                aria-pressed={soundEnabled}
                aria-label={soundEnabled ? 'Turn payment sound off' : 'Turn payment sound on'}
                className="inline-flex min-h-[36px] items-center gap-1.5 rounded-lg border border-line bg-card px-2.5 text-[11px] font-bold text-muted transition hover:border-brand/40 hover:text-ink"
              >
                {soundEnabled ? <Volume2 className="h-3.5 w-3.5 text-brand" /> : <VolumeX className="h-3.5 w-3.5" />} Sound {soundEnabled ? 'on' : 'off'}
              </button>
            </div>
            <dl className="mt-3 grid grid-cols-2 gap-2.5 text-[11px]">
              <div><dt className="font-bold uppercase tracking-wider text-muted">Invoice number</dt><dd className="mt-0.5 break-all font-mono font-bold text-ink">{instructions.invoiceNumber ?? invoiceNumber ?? 'Pending'}</dd></div>
              <div><dt className="font-bold uppercase tracking-wider text-muted">Order reference</dt><dd className="mt-0.5 break-all font-mono font-bold text-ink">{instructions.orderNumber}</dd></div>
              <div><dt className="font-bold uppercase tracking-wider text-muted">Product</dt><dd className="mt-0.5 font-bold text-ink">{productName || 'Swappy service'}</dd></div>
              <div><dt className="font-bold uppercase tracking-wider text-muted">Method</dt><dd className="mt-0.5 font-bold text-ink">{isFam ? 'UPI (INR)' : isCrypto ? 'Cryptocurrency (USD)' : 'Wallet'}</dd></div>
              <div><dt className="font-bold uppercase tracking-wider text-muted">Invoice total</dt><dd className="mt-0.5 font-bold text-ink">{orderTotal !== undefined && invoiceCurrency ? formatMoney(orderTotal, invoiceCurrency) : `${instructions.amount.toFixed(2)} ${instructions.currency}`} <span className="font-normal text-muted">({invoiceCurrency ?? instructions.currency})</span></dd></div>
              <div><dt className="font-bold uppercase tracking-wider text-muted">Status</dt><dd className="mt-0.5 font-bold text-ink">{PAYMENT_STATUS_LABELS[instructions.status] ?? instructions.status}</dd></div>
              {instructions.expiresAt && <div className="col-span-2"><dt className="font-bold uppercase tracking-wider text-muted">Expiry</dt><dd className="mt-0.5 inline-flex items-center gap-1 font-bold text-ink"><Clock className="h-3 w-3" /> {formatDateTime(instructions.expiresAt)}</dd></div>}
            </dl>
          </div>

          <div className="space-y-4 p-4 sm:p-5">
            <div className="rounded-xl border border-brand/30 bg-brand-soft/60 p-4 text-center">
              <p className="text-[10px] font-bold uppercase tracking-[0.16em] text-muted">Amount to pay in {instructions.settlementCurrency}</p>
              <p className="mt-1.5 font-display text-3xl font-extrabold tracking-[-0.04em] text-ink">{formatMoney(instructions.settlementAmount, instructions.settlementCurrency)}</p>
              <button type="button" onClick={() => void copy('amount', String(instructions.settlementAmount))} className="mt-2 inline-flex items-center gap-1 text-[11px] font-bold text-muted hover:text-ink">
                {copiedField === 'amount' ? <Check className="h-3 w-3 text-brand" /> : <Copy className="h-3 w-3" />} {copiedField === 'amount' ? 'Amount copied' : 'Copy amount'}
              </button>
            </div>

            {instructions.qrUrl && (
              <div className="flex justify-center">
                <div className="rounded-2xl border border-line bg-white p-3 shadow-soft">
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img src={instructions.qrUrl} alt="Payment QR code from the provider" width={200} height={200} loading="lazy" decoding="async" className="h-[200px] w-[200px] rounded-lg object-contain" />
                </div>
              </div>
            )}

            {instructions.paymentAddress && (
              <div className="rounded-xl border border-line bg-elevated/40 p-3 text-xs">
                <p className="text-[10px] font-bold uppercase tracking-wider text-muted">Payment address (from the provider)</p>
                <div className="mt-1.5 flex flex-wrap items-center gap-2">
                  <code className="break-all font-mono text-xs font-bold text-ink">{instructions.paymentAddress}</code>
                  <button type="button" onClick={() => void copy('address', instructions.paymentAddress ?? '')} className="inline-flex items-center gap-1 rounded-lg border border-line bg-card px-2 py-1 text-[10px] font-bold text-muted transition hover:border-brand/40 hover:text-ink">
                    {copiedField === 'address' ? <Check className="h-3 w-3 text-brand" /> : <Copy className="h-3 w-3" />} {copiedField === 'address' ? 'Copied' : 'Copy address'}
                  </button>
                </div>
              </div>
            )}
            {instructions.network && <p className="text-[11px] text-muted">Network / currency: <strong className="text-ink">{instructions.network}</strong></p>}

            {isFam && (
              <p className="text-xs leading-relaxed text-muted">
                Scan the QR with any UPI app or use the payment address, then pay exactly {formatMoney(instructions.settlementAmount, 'INR')}. Your service activates only after the provider confirms the payment on our server.
              </p>
            )}
            {isCrypto && (
              <p className="text-xs leading-relaxed text-muted">
                Open the provider checkout to choose a coin and send the exact amount shown. A deposit address and network appear when the provider returns them; this store never invents one. Your service activates only after the provider confirms the payment.
              </p>
            )}

            <div className="flex flex-wrap gap-2">
              {instructions.checkoutUrl && (
                <a href={instructions.checkoutUrl} target="_blank" rel="noopener noreferrer" className={buttonClass('primary', 'md')}>
                  <ExternalLink className="h-4 w-4" /> Open payment page
                </a>
              )}
              {instructions.upiIntent && (
                <a href={instructions.upiIntent} className={buttonClass('secondary', 'md')}>
                  <Smartphone className="h-4 w-4" /> Open UPI app
                </a>
              )}
            </div>

            {soundBlocked && <p className="text-[11px] text-muted">Your browser blocked the confirmation sound. The highlighted payment details above are ready.</p>}
            {notice && <p role="alert" className="rounded-xl border border-warning/30 bg-warning/10 px-3.5 py-2.5 text-xs leading-relaxed text-warning">{notice}</p>}
            {terminal ? (
              <Button type="button" size="lg" onClick={() => { setInstructions(null); setCreated(false); setNotice(null); }} className="w-full">
                <RefreshCw className="h-4 w-4" /> Start a new payment attempt
              </Button>
            ) : (
              <Button type="button" size="lg" onClick={() => void checkPayment()} disabled={checking} className="w-full">
                {checking ? <RefreshCw className="h-4 w-4 animate-spin" /> : <RefreshCw className="h-4 w-4" />} {checking ? 'Checking with provider…' : "I've paid — check status"}
              </Button>
            )}
            <p className="text-center text-[11px] leading-relaxed text-muted">Payment status is verified on the server. A browser redirect never activates a service.</p>
          </div>
        </section>
      )}
    </div>
  );
}
