'use client';

import Link from 'next/link';
import { useEffect, useRef, useState } from 'react';
import {
  AlertTriangle,
  ArrowRight,
  Check,
  Clock,
  Copy,
  CreditCard,
  FileText,
  Headphones,
  Loader2,
  PartyPopper,
  Server,
  ShieldCheck,
} from 'lucide-react';
import { Badge, Button, ButtonLink, StatusBadge, buttonClass } from '@/components/ui';
import { formatDate, formatDateTime, formatMoney } from '@/lib/format';
import { ORDER_STATUS_LABELS, type CurrencyCode } from '@/lib/constants';
import { cn } from '@/lib/utils';

export interface SuccessOrder {
  id: string;
  orderNumber: string;
  status: string;
  currency: CurrencyCode;
  subtotal: number;
  discount: number;
  tax: number;
  total: number;
  baseTotalUsd: number;
  exchangeRate: number;
  couponCode: string | null;
  paidAt: string | null;
  provisioningError: string | null;
  createdAt: string;
  customerEmail: string | null;
  invoice: { invoiceNumber: string; status: string; dueAt: string; lineItems: { label: string; detail?: string | null; amount: number }[] } | null;
  items: { id: string; productName: string; productSlug: string; billingCycle: string; price: number }[];
  payments: { gateway: string; method: string; status: string; currency: CurrencyCode; amount: number; settlementCurrency: CurrencyCode; settlementAmount: number; providerPaymentId: string | null; createdAt: string; verifiedAt: string | null }[];
  services: { id: string; name: string; status: string; type: string }[];
}

function isPaid(status: string) {
  return ['PAID', 'PROVISIONING', 'ACTIVE', 'SUSPENDED'].includes(status);
}

export function CheckoutSuccess({ order: initialOrder }: { order: SuccessOrder }) {
  const [order, setOrder] = useState(initialOrder);
  const [copied, setCopied] = useState(false);
  const [polling, setPolling] = useState(false);
  const checkRef = useRef<SVGSVGElement>(null);

  const paid = isPaid(order.status);
  const active = order.status === 'ACTIVE';
  const failed = order.status === 'PROVISIONING_FAILED';
  const manualPending = order.status === 'PROVISIONING' && /manual/i.test(order.provisioningError ?? '');
  const payment = order.payments.find((p) => p.status === 'SUCCESS') ?? order.payments[0] ?? null;

  useEffect(() => {
    if (!paid || active || failed) return;
    let stopped = false;
    const poll = async () => {
      try {
        setPolling(true);
        const response = await fetch(`/api/orders/${order.id}/status`, { cache: 'no-store' });
        const body = await response.json().catch(() => null);
        if (!stopped && response.ok && body?.ok) {
          const nextStatus = body.data.orderStatus as string;
          const nextError = body.data.provisioningError as string | null | undefined;
          setOrder((current) => ({ ...current, status: nextStatus, provisioningError: nextError ?? current.provisioningError }));
        }
      } catch {
        /* keep polling */
      } finally {
        if (!stopped) setPolling(false);
      }
    };
    const timeout = window.setTimeout(() => void poll(), 1200);
    const interval = window.setInterval(() => void poll(), 4000);
    return () => {
      stopped = true;
      window.clearTimeout(timeout);
      window.clearInterval(interval);
    };
  }, [paid, active, failed, order.id]);

  // Peak-end moment: draw the success tick when the order is confirmed paid.
  useEffect(() => {
    if (!paid) return;
    if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) return;
    let cleanup: (() => void) | undefined;
    let cancelled = false;
    import('animejs').then(({ animate }) => {
      if (cancelled || !checkRef.current) return;
      const circle = checkRef.current.querySelector('[data-check-circle]');
      const tick = checkRef.current.querySelector('[data-check-tick]');
      if (!circle || !tick) return;
      const a = animate(circle, { scale: [0.6, 1], opacity: [0, 1], duration: 620, ease: 'outElastic(1, .55)' });
      const b = animate(tick, { strokeDashoffset: [100, 0], duration: 520, delay: 260, ease: 'out(3)' });
      cleanup = () => {
        a.pause();
        b.pause();
      };
    });
    return () => {
      cancelled = true;
      cleanup?.();
    };
  }, [paid]);

  const copy = async () => {
    try {
      await navigator.clipboard.writeText(order.orderNumber);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 1800);
    } catch {
      /* ignore */
    }
  };

  const title = !paid
    ? 'Payment not confirmed yet'
    : active
      ? 'Your server is ready.'
      : failed
        ? 'Payment received. Setup needs attention.'
        : manualPending
          ? 'Payment confirmed. Our team is setting up your server.'
          : 'Payment confirmed. We are building your server.';

  const subtitle = !paid
    ? 'We have not received a verified payment for this order. If you completed a payment, wait a few seconds or check with your payment provider.'
    : active
      ? 'Everything is provisioned and ready. Open My Services to see your server details, credentials and controls.'
      : failed
        ? 'Your payment is safe. Automated provisioning did not complete, so our team has been notified and can retry it from the admin panel.'
        : manualPending
          ? 'VPS, RDP, dedicated and custom services are set up by our engineers after payment. You will see live status and credentials in My Services as soon as setup completes.'
          : 'Your payment is verified and a provisioning job is running now. This page updates automatically. You can also open My Services at any time.';

  return (
    <div className="container-x py-10 sm:py-14">
      <div className="mx-auto max-w-4xl">
        <div className="relative overflow-hidden rounded-[28px] border border-line bg-card p-6 text-center shadow-lift sm:p-10">
          <div className="pointer-events-none absolute inset-0" aria-hidden="true">
            <div className="grid-pattern absolute inset-0 opacity-40" />
            <div className={cn('absolute left-1/2 top-0 h-64 w-[520px] -translate-x-1/2 rounded-full blur-[90px]', !paid ? 'bg-warning/15' : failed ? 'bg-danger/15' : 'bg-brand/20')} />
          </div>
          <div className="relative">
            <div className="relative mx-auto flex h-28 w-28 items-center justify-center">
              {!paid ? (
                <span className="flex h-20 w-20 items-center justify-center rounded-full border border-warning/30 bg-warning/10 text-warning">
                  <Clock className="h-9 w-9" />
                </span>
              ) : failed ? (
                <span className="flex h-20 w-20 items-center justify-center rounded-full border border-danger/30 bg-danger/10 text-danger">
                  <AlertTriangle className="h-9 w-9" />
                </span>
              ) : (
                <>
                  {!active && <span className="absolute inset-0 animate-ping rounded-full bg-brand/10" />}
                  <span className="absolute inset-0 rounded-full border border-brand/25" />
                  <span className="absolute inset-3 rounded-full border border-dashed border-brand/30" />
                  <svg ref={checkRef} viewBox="0 0 96 96" className="relative h-24 w-24" aria-hidden="true">
                    <circle data-check-circle cx="48" cy="48" r="38" fill="rgb(var(--brand) / 0.12)" stroke="rgb(var(--brand))" strokeWidth="3" style={{ transformOrigin: '48px 48px' }} />
                    <path data-check-tick d="M31 49.5 43 61l22-25" fill="none" stroke="rgb(var(--brand))" strokeWidth="6" strokeLinecap="round" strokeLinejoin="round" pathLength={100} strokeDasharray={100} strokeDashoffset={0} />
                  </svg>
                </>
              )}
              {active && (
                <span className="pointer-events-none absolute inset-0" aria-hidden="true">
                  {Array.from({ length: 12 }).map((_, index) => (
                    <span
                      key={index}
                      className="success-dot absolute left-1/2 top-1/2 h-1.5 w-1.5 rounded-full bg-brand"
                      style={{ ['--i' as string]: index }}
                    />
                  ))}
                </span>
              )}
            </div>

            <div className="mt-4 flex flex-wrap items-center justify-center gap-2">
              <StatusBadge status={order.status} label={ORDER_STATUS_LABELS[order.status] ?? order.status} />
              <Badge variant="outline" className="font-mono">{order.orderNumber}</Badge>
            </div>
            <h1 className="mx-auto mt-5 max-w-2xl text-balance font-display text-3xl font-extrabold tracking-[-0.04em] text-ink sm:text-[42px]">{title}</h1>
            <p className="mx-auto mt-4 max-w-2xl text-balance text-sm leading-relaxed text-muted sm:text-[15px]">{subtitle}</p>

            {(paid && !active && !failed && !manualPending) && (
              <div className="mx-auto mt-6 inline-flex items-center gap-2 rounded-full border border-brand/25 bg-brand-soft px-4 py-2 text-xs font-bold text-ink">
                <Loader2 className="h-3.5 w-3.5 animate-spin text-brand" />
                {polling ? 'Checking provisioning status…' : 'Provisioning in progress'}
              </div>
            )}
            {failed && order.provisioningError && (
              <div className="mx-auto mt-6 max-w-2xl rounded-xl border border-danger/30 bg-danger/10 px-4 py-3 text-left text-xs leading-relaxed text-danger">
                <strong>Provisioning error:</strong> {order.provisioningError}
              </div>
            )}

            <div className="mt-8 flex flex-col justify-center gap-3 sm:flex-row">
              <ButtonLink href="/dashboard/services" size="lg">
                <Server className="h-4 w-4" /> Go to My Services
              </ButtonLink>
              {failed || manualPending ? (
                <ButtonLink href="/dashboard/tickets/new" size="lg" variant="secondary">
                  <Headphones className="h-4 w-4" /> Contact support
                </ButtonLink>
              ) : !paid ? (
                <Link href={`/checkout?product=${encodeURIComponent(order.items[0]?.productSlug ?? '')}`} className={buttonClass('secondary', 'lg')}>
                  <CreditCard className="h-4 w-4" /> Return to checkout
                </Link>
              ) : (
                <ButtonLink href="/dashboard/invoices" size="lg" variant="secondary">
                  <FileText className="h-4 w-4" /> View invoices
                </ButtonLink>
              )}
            </div>
          </div>
        </div>

        <div className="mt-6 grid gap-5 lg:grid-cols-[1.15fr_0.85fr]">
          <div className="card-base overflow-hidden">
            <div className="flex items-center justify-between gap-3 border-b border-line px-5 py-4 sm:px-6">
              <h2 className="font-display text-base font-bold text-ink">Order summary</h2>
              <button type="button" onClick={copy} className="inline-flex items-center gap-1.5 text-xs font-semibold text-muted hover:text-ink">
                {copied ? <Check className="h-3.5 w-3.5 text-brand" /> : <Copy className="h-3.5 w-3.5" />}
                {copied ? 'Copied' : 'Copy order number'}
              </button>
            </div>
            <div className="space-y-3 p-5 sm:p-6">
              {(order.invoice?.lineItems ?? order.items.map((item) => ({ label: item.productName, detail: null, amount: item.price }))).map((line, index) => (
                <div key={index} className="flex items-start justify-between gap-4 text-sm">
                  <div>
                    <p className="font-semibold text-ink">{line.label}</p>
                    {line.detail && <p className="text-[11px] text-muted">{line.detail}</p>}
                  </div>
                  <span className="shrink-0 font-semibold text-ink">{formatMoney(line.amount, order.currency)}</span>
                </div>
              ))}
              <div className="space-y-1.5 border-t border-line pt-3 text-sm">
                <div className="flex justify-between text-muted"><span>Subtotal</span><span>{formatMoney(order.subtotal, order.currency)}</span></div>
                {order.discount > 0 && (
                  <div className="flex justify-between text-brand"><span>Discount{order.couponCode ? ` (${order.couponCode})` : ''}</span><span>−{formatMoney(order.discount, order.currency)}</span></div>
                )}
                {order.tax > 0 && <div className="flex justify-between text-muted"><span>Tax</span><span>{formatMoney(order.tax, order.currency)}</span></div>}
                <div className="flex items-center justify-between border-t border-line pt-2.5">
                  <span className="font-bold text-ink">Total</span>
                  <span className="font-display text-xl font-bold text-ink">{formatMoney(order.total, order.currency)}</span>
                </div>
                <p className="text-right text-[11px] text-muted">Base total: {formatMoney(order.baseTotalUsd, 'USD')} · rate applied 1 USD = {order.currency} {order.exchangeRate.toFixed(2)}</p>
              </div>
            </div>
          </div>

          <div className="space-y-5">
            <div className="card-base p-5 sm:p-6">
              <h2 className="flex items-center gap-2 font-display text-base font-bold text-ink"><ShieldCheck className="h-4 w-4 text-brand" /> Payment &amp; invoice</h2>
              <dl className="mt-4 space-y-3 text-sm">
                <div className="flex justify-between gap-3"><dt className="text-muted">Invoice</dt><dd className="font-mono text-xs font-semibold text-ink">{order.invoice?.invoiceNumber ?? '—'}</dd></div>
                <div className="flex justify-between gap-3"><dt className="text-muted">Invoice currency</dt><dd className="font-semibold text-ink">{order.currency}</dd></div>
                {payment && (
                  <>
                    <div className="flex justify-between gap-3"><dt className="text-muted">Method</dt><dd className="font-semibold capitalize text-ink">{payment.gateway === 'famgateway' ? 'UPI via FamGateway' : payment.gateway === 'nowpayments' ? 'Crypto via NOWPayments' : payment.gateway}</dd></div>
                    <div className="flex justify-between gap-3"><dt className="text-muted">Settlement</dt><dd className="font-semibold text-ink">{formatMoney(payment.settlementAmount, payment.settlementCurrency)}</dd></div>
                    <div className="flex justify-between gap-3"><dt className="text-muted">Paid</dt><dd className="font-semibold text-ink">{formatDateTime(payment.verifiedAt ?? payment.createdAt)}</dd></div>
                    {payment.providerPaymentId && (
                      <div className="flex justify-between gap-3"><dt className="text-muted">Provider reference</dt><dd className="max-w-[170px] truncate font-mono text-[11px] text-ink">{payment.providerPaymentId}</dd></div>
                    )}
                  </>
                )}
                <div className="flex justify-between gap-3"><dt className="text-muted">Order created</dt><dd className="font-semibold text-ink">{formatDate(order.createdAt)}</dd></div>
                {order.customerEmail && <div className="flex justify-between gap-3"><dt className="text-muted">Receipt email</dt><dd className="max-w-[180px] truncate font-semibold text-ink">{order.customerEmail}</dd></div>}
              </dl>
            </div>

            {order.services.length > 0 && (
              <div className="card-base p-5 sm:p-6">
                <h2 className="flex items-center gap-2 font-display text-base font-bold text-ink"><PartyPopper className="h-4 w-4 text-brand" /> Services on this order</h2>
                <div className="mt-4 space-y-2.5">
                  {order.services.map((service) => (
                    <Link key={service.id} href={`/dashboard/services/${service.id}`} className="flex items-center justify-between gap-3 rounded-xl border border-line bg-elevated/50 px-3.5 py-3 transition hover:border-brand/40">
                      <div className="min-w-0">
                        <p className="truncate text-sm font-bold text-ink">{service.name}</p>
                        <p className="text-[11px] text-muted">{service.type.replace(/_/g, ' ')}</p>
                      </div>
                      <StatusBadge status={service.status} />
                    </Link>
                  ))}
                </div>
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
