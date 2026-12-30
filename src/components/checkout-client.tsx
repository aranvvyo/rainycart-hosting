'use client';

import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertCircle,
  ArrowLeft,
  ArrowRight,
  BadgeCheck,
  Bitcoin,
  Check,
  CheckCircle2,
  ChevronDown,
  Clock,
  Copy,
  CreditCard,
  Cpu,
  ExternalLink,
  Gamepad2,
  HardDrive,
  Info,
  LockKeyhole,
  MemoryStick,
  Network,
  QrCode,
  RefreshCw,
  Server,
  ShieldCheck,
  ShoppingBag,
  Smartphone,
  Ticket,
  Wallet,
  Zap,
  Volume2,
  VolumeX,
} from 'lucide-react';
import { CategoryIcon } from '@/components/category-icon';
import { useCurrency } from '@/components/providers';
import { PAYMENT_DETAILS_ID, useInvoicePaymentExperience } from '@/components/use-invoice-payment';
import { Badge, Button, Field, buttonClass } from '@/components/ui';
import {
  BILLING_CYCLE_CODES,
  BILLING_CYCLES,
  CATEGORIES,
  CURRENCIES,
  CURRENCY_CODES,
  PAYMENT_STATUS_LABELS,
  type BillingCycleCode,
  type CurrencyCode,
  type ProductCategoryCode,
} from '@/lib/constants';
import { calculateQuote, PricingError, type CatalogProduct, type PricingCoupon } from '@/lib/pricing';
import type { PricingTier } from '@/lib/pricing-tiers';
import { formatDateTime, formatMoney, mbToGb, roundMoney } from '@/lib/format';
import { cn } from '@/lib/utils';

export interface CheckoutViewer {
  loggedIn: boolean;
  emailVerified: boolean;
  name: string;
  email: string;
  walletBalanceUsd: number;
}

export interface CheckoutGateways {
  famgateway: boolean;
  nowpayments: boolean;
  wallet: boolean;
  maintenance?: { famgateway: string | null; nowpayments: string | null };
}

export interface CheckoutTierOption extends PricingTier {
  eligible: boolean;
  reason: string | null;
}

interface PaymentInstructions {
  paymentId: string;
  orderId: string;
  orderNumber: string;
  invoiceId: string | null;
  invoiceNumber: string | null;
  gateway: string;
  status: string;
  currency: CurrencyCode;
  amount: number;
  baseCurrencyAmount: number;
  settlementCurrency: CurrencyCode;
  settlementAmount: number;
  settlementExchangeRate: number;
  settlementRateFetchedAt: string | null;
  checkoutUrl: string | null;
  qrUrl: string | null;
  upiIntent: string | null;
  paymentAddress: string | null;
  network: string | null;
  expiresAt: string | null;
  orderStatus: string;
  alreadyPaid?: boolean;
}

interface Props {
  products: CatalogProduct[];
  initialProductSlug?: string;
  initialCycle?: BillingCycleCode;
  initialCurrency?: CurrencyCode | null;
  initialConfigId?: string | null;
  initialAddonIds?: string[];
  initialLocation?: string | null;
  initialOs?: string | null;
  taxPercent: number;
  gateways: CheckoutGateways;
  viewer: CheckoutViewer;
  tiers: CheckoutTierOption[];
}

type Method = 'wallet' | 'famgateway' | 'nowpayments';

const METHOD_META: Record<Method, { title: string; description: string; icon: typeof Wallet; tag: string }> = {
  wallet: { title: 'Swappy Wallet', description: 'Pay from your USD wallet balance. Activation starts instantly.', icon: Wallet, tag: 'Instant' },
  famgateway: { title: 'UPI via FamGateway', description: 'Pay in INR with any UPI app. QR code, UPI intent and a hosted checkout link.', icon: Smartphone, tag: 'INR / UPI' },
  nowpayments: { title: 'Cryptocurrency via NOWPayments', description: 'Pay with BTC, ETH, USDT and other supported coins on a hosted invoice.', icon: Bitcoin, tag: 'Crypto' },
};

function settlementFor(
  method: Method,
  quote: { currency: CurrencyCode; total: number; baseTotalUsd: number },
  rates: Record<CurrencyCode, number>
): { currency: CurrencyCode; amount: number; rate: number } {
  if (method === 'famgateway') {
    const rate = rates.INR || 0;
    const amount = quote.currency === 'INR' ? quote.total : roundMoney(quote.baseTotalUsd * rate);
    return { currency: 'INR', amount, rate };
  }
  return { currency: 'USD', amount: quote.baseTotalUsd, rate: 1 };
}

export function CheckoutClient({
  products,
  initialProductSlug,
  initialCycle = 'MONTHLY',
  initialCurrency = null,
  initialConfigId = null,
  initialAddonIds = [],
  initialLocation = null,
  initialOs = null,
  taxPercent,
  gateways,
  viewer,
  tiers,
}: Props) {
  const router = useRouter();
  const { currency, rates, setCurrency } = useCurrency();

  const firstProduct = products.find((p) => p.slug === initialProductSlug) ?? products[0] ?? null;
  const firstConfig = firstProduct?.configurations.find((c) => c.isDefault) ?? firstProduct?.configurations[0] ?? null;

  const [productSlug, setProductSlug] = useState(firstProduct?.slug ?? '');
  const [configId, setConfigId] = useState(
    initialConfigId && firstProduct?.configurations.some((c) => c.id === initialConfigId) ? initialConfigId : (firstConfig?.id ?? '')
  );
  const [addonIds, setAddonIds] = useState<string[]>(
    initialAddonIds.filter((id) => firstProduct?.addons.some((a) => a.id === id))
  );
  const [location, setLocation] = useState(
    initialLocation && firstProduct?.locations.includes(initialLocation) ? initialLocation : (firstProduct?.locations[0] ?? '')
  );
  const [os, setOs] = useState(
    initialOs && firstProduct?.operatingSystems.includes(initialOs) ? initialOs : (firstProduct?.operatingSystems[0] ?? '')
  );
  const [gameVersion, setGameVersion] = useState('');
  const [cycle, setCycle] = useState<BillingCycleCode>(initialCycle);
  const [tierId, setTierId] = useState<string>(() => {
    if (tiers.some((tier) => tier.id === 'starter' && tier.eligible)) return 'starter';
    return tiers.find((tier) => tier.eligible)?.id ?? '';
  });

  const [coupon, setCoupon] = useState<PricingCoupon | null>(null);
  const [couponInput, setCouponInput] = useState('');
  const [couponBusy, setCouponBusy] = useState(false);
  const [couponMessage, setCouponMessage] = useState<{ type: 'ok' | 'error'; text: string } | null>(null);

  const [method, setMethod] = useState<Method | ''>(() => {
    if (viewer.loggedIn && gateways.wallet && viewer.walletBalanceUsd > 0) return 'wallet';
    if (gateways.famgateway) return 'famgateway';
    if (gateways.nowpayments) return 'nowpayments';
    if (viewer.loggedIn && gateways.wallet) return 'wallet';
    return '';
  });

  const [pendingOrderId, setPendingOrderId] = useState<string | null>(null);
  const [instructions, setInstructions] = useState<PaymentInstructions | null>(null);
  const [step, setStep] = useState<'configure' | 'paying'>('configure');
  const [busy, setBusy] = useState(false);
  const [checking, setChecking] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);
  const [now, setNow] = useState(() => Date.now());
  const [paymentNotice, setPaymentNotice] = useState<string | null>(null);
  const didApplyInitialCurrency = useRef(false);

  // Apply an explicit currency choice carried from the pricing page.
  useEffect(() => {
    if (didApplyInitialCurrency.current) return;
    didApplyInitialCurrency.current = true;
    if (initialCurrency && CURRENCY_CODES.includes(initialCurrency) && initialCurrency !== currency) {
      setCurrency(initialCurrency);
    }
  }, [initialCurrency, currency, setCurrency]);

  useEffect(() => {
    if (step !== 'paying') return;
    const timer = window.setInterval(() => setNow(Date.now()), 1000);
    return () => window.clearInterval(timer);
  }, [step]);

  const product = products.find((p) => p.slug === productSlug) ?? null;
  const config = product?.configurations.find((c) => c.id === configId) ?? product?.configurations[0] ?? null;
  const cycleMeta = BILLING_CYCLES[cycle];
  const productTiers = tiers.map((tier) => (product && product.disabledTiers.includes(tier.id) ? { ...tier, eligible: false, reason: 'Not available for this product.' } : tier));
  const selectedTier = productTiers.find((tier) => tier.id === tierId && tier.eligible) ?? productTiers.find((tier) => tier.eligible) ?? null;
  const tierPricing = selectedTier ? { id: selectedTier.id, name: selectedTier.name, multiplier: selectedTier.multiplier } : null;

  const quoteResult = useMemo(() => {
    if (!product) return { quote: null, error: 'Select a product to continue.' };
    try {
      return {
        quote: calculateQuote({
          product,
          configurationId: config?.id ?? null,
          addonIds,
          billingCycle: cycle,
          currency,
          rate: rates[currency] || 1,
          taxPercent,
          coupon,
          tier: tierPricing,
        }),
        error: null,
      };
    } catch (err) {
      return { quote: null, error: err instanceof PricingError ? err.message : 'Could not calculate a price.' };
    }
  }, [product, config?.id, addonIds, cycle, currency, rates, taxPercent, coupon, selectedTier?.id, selectedTier?.multiplier, selectedTier?.name]);
  const quote = quoteResult.quote;

  const enabledMethods = useMemo(() => {
    const list: Method[] = [];
    if (viewer.loggedIn && gateways.wallet) list.push('wallet');
    if (gateways.famgateway) list.push('famgateway');
    if (gateways.nowpayments) list.push('nowpayments');
    return list;
  }, [gateways, viewer.loggedIn]);

  const settlement = quote && method ? settlementFor(method, quote, rates) : null;
  const canOrder = Boolean(product?.automatedReady && quote && !quoteResult.error);
  const walletInsufficient = Boolean(method === 'wallet' && quote && viewer.walletBalanceUsd + 0.005 < quote.baseTotalUsd);

  const selectProduct = (slug: string) => {
    const next = products.find((p) => p.slug === slug);
    if (!next && slug !== '') return;
    setProductSlug(slug);
    const nextConfig = next?.configurations.find((c) => c.isDefault) ?? next?.configurations[0];
    setConfigId(nextConfig?.id ?? '');
    setAddonIds([]);
    setLocation(next?.locations[0] ?? '');
    setOs(next?.operatingSystems[0] ?? '');
    setGameVersion('');
    setCoupon(null);
    setCouponInput('');
    setCouponMessage(null);
    setPendingOrderId(null);
    setError(null);
  };

  const changeCurrency = (next: CurrencyCode) => {
    if (step === 'paying') return;
    setCurrency(next);
    setPendingOrderId(null);
    setError(null);
  };

  const applyCoupon = async () => {
    const code = couponInput.trim().toUpperCase();
    if (!code || !product) {
      setCoupon(null);
      setCouponMessage(null);
      return;
    }
    setCouponBusy(true);
    setCouponMessage(null);
    try {
      const response = await fetch('/api/checkout/quote', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          productSlug: product.slug,
          configurationId: config?.id,
          addonIds,
          billingCycle: cycle,
          currency,
          couponCode: code,
          tierId: tierPricing?.id ?? null,
        }),
      });
      const body = await response.json();
      if (!response.ok || !body.ok) throw new Error(body.error || 'Could not validate this coupon.');
      if (body.data.appliedCoupon) {
        setCoupon(body.data.appliedCoupon as PricingCoupon);
        setCouponInput(code);
        setCouponMessage({ type: 'ok', text: `Coupon ${code} applied.` });
      } else {
        setCoupon(null);
        setCouponMessage({ type: 'error', text: 'This coupon could not be applied.' });
      }
    } catch (err) {
      setCoupon(null);
      setCouponMessage({ type: 'error', text: err instanceof Error ? err.message : 'Could not validate this coupon.' });
    } finally {
      setCouponBusy(false);
    }
  };

  const removeCoupon = () => {
    setCoupon(null);
    setCouponInput('');
    setCouponMessage(null);
  };

  const payForOrder = useCallback(
    async (orderId: string, selectedMethod: Method) => {
      const response = await fetch(`/api/orders/${orderId}/pay`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ gateway: selectedMethod }),
      });
      const body = await response.json().catch(() => null);
      if (response.status === 401) {
        window.location.href = `/login?next=${encodeURIComponent(window.location.pathname + window.location.search)}`;
        return;
      }
      if (!response.ok || !body?.ok) throw new Error(body?.error || 'Could not start the payment.');
      const next = body.data as PaymentInstructions;
      setInstructions(next);
      setStep('paying');
      setError(null);
      setPaymentNotice(null);
      setNow(Date.now());
      if (selectedMethod === 'nowpayments' && next.checkoutUrl) {
        window.open(next.checkoutUrl, '_blank', 'noopener,noreferrer');
      }
      if (selectedMethod === 'wallet' || next.alreadyPaid) {
        if (['PAID', 'PROVISIONING', 'ACTIVE', 'SUSPENDED'].includes(next.orderStatus)) {
          router.push(`/checkout/success?order=${orderId}`);
        }
      }
    },
    [router]
  );

  const handlePay = async () => {
    if (busy) return;
    setError(null);
    if (!viewer.loggedIn) {
      router.push(`/login?next=${encodeURIComponent(typeof window !== 'undefined' ? window.location.pathname + window.location.search : '/checkout')}`);
      return;
    }
    if (!viewer.emailVerified) {
      setError('Verify your email address before placing an order.');
      return;
    }
    if (!product || !quote || !canOrder || !method) return;
    setBusy(true);
    try {
      let orderId = pendingOrderId;
      if (!orderId) {
        const idempotencyKey = typeof crypto !== 'undefined' && 'randomUUID' in crypto ? crypto.randomUUID() : `${Date.now()}-${Math.random()}`;
        const response = await fetch('/api/orders', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            productSlug: product.slug,
            configurationId: config?.id,
            addonIds,
            billingCycle: cycle,
            currency,
            location,
            operatingSystem: os,
            gameVersion: gameVersion.trim() || null,
            couponCode: coupon?.code ?? null,
            tierId: tierPricing?.id ?? null,
            idempotencyKey,
          }),
        });
        const body = await response.json().catch(() => null);
        if (response.status === 401) {
          window.location.href = `/login?next=${encodeURIComponent(window.location.pathname + window.location.search)}`;
          return;
        }
        if (!response.ok || !body?.ok) throw new Error(body?.error || 'Could not create your order.');
        orderId = body.data.order.id as string;
        setPendingOrderId(orderId);
      }
      await payForOrder(orderId, method);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Something went wrong. Please try again.');
    } finally {
      setBusy(false);
    }
  };

  const checkPayment = useCallback(async () => {
    if (!instructions) return;
    setChecking(true);
    try {
      const response = await fetch(`/api/orders/${instructions.orderId}/status`, { cache: 'no-store' });
      const body = await response.json().catch(() => null);
      if (!response.ok || !body?.ok) return;
      const data = body.data as {
        orderStatus: string;
        paymentStatus: string | null;
        orderId: string;
        paymentId?: string | null;
      };
      setInstructions((current) => (current ? { ...current, status: data.paymentStatus ?? current.status, orderStatus: data.orderStatus } : current));
      if (['ACTIVE', 'PROVISIONING', 'PAID', 'SUSPENDED'].includes(data.orderStatus)) {
        router.push(`/checkout/success?order=${instructions.orderId}`);
      } else if (data.paymentStatus && ['FAILED', 'EXPIRED', 'CANCELLED', 'UNDERPAID', 'REFUNDED'].includes(data.paymentStatus)) {
        setPaymentNotice(
          data.paymentStatus === 'UNDERPAID'
            ? 'The provider reported an underpayment. Your service will not be activated until the full amount is confirmed. Our billing team will contact you.'
            : data.paymentStatus === 'EXPIRED'
              ? 'This payment session expired. Start a new payment attempt to continue.'
              : `The payment was ${data.paymentStatus.toLowerCase()}. You can try again or choose another method.`
        );
      }
    } catch {
      /* keep polling quietly */
    } finally {
      setChecking(false);
    }
  }, [instructions, router]);

  const paymentTerminal = Boolean(
    instructions && ['FAILED', 'EXPIRED', 'CANCELLED', 'UNDERPAID', 'REFUNDED'].includes(instructions.status)
  );

  // Poll while a provider payment is pending. Never faster than every 30 seconds.
  useEffect(() => {
    if (step !== 'paying' || !instructions || paymentTerminal) return;
    if (['PAID', 'PROVISIONING', 'ACTIVE', 'SUSPENDED'].includes(instructions.orderStatus)) return;
    const interval = window.setInterval(() => {
      void checkPayment();
    }, 30000);
    return () => window.clearInterval(interval);
  }, [step, instructions, paymentTerminal, checkPayment]);

  const copyOrderNumber = async () => {
    if (!instructions) return;
    try {
      await navigator.clipboard.writeText(instructions.orderNumber);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 1800);
    } catch {
      /* clipboard may be unavailable */
    }
  };

  if (!product) {
    return (
      <div className="container-x py-20 text-center">
        <h1 className="font-display text-2xl font-bold text-ink">No product selected</h1>
        <p className="mt-2 text-sm text-muted">Choose a hosting plan to start configuring your server.</p>
        <Link href="/pricing" className={buttonClass('primary', 'md', 'mt-6')}>
          Browse plans <ArrowRight className="h-4 w-4" />
        </Link>
      </div>
    );
  }

  const meta = CATEGORIES[product.category as ProductCategoryCode] ?? CATEGORIES.CUSTOM;
  const remainingMs = instructions?.expiresAt ? Math.max(0, new Date(instructions.expiresAt).getTime() - now) : null;
  const remainingLabel =
    remainingMs !== null
      ? `${String(Math.floor(remainingMs / 60000)).padStart(2, '0')}:${String(Math.floor((remainingMs % 60000) / 1000)).padStart(2, '0')}`
      : null;

  return (
    <div className="container-x py-8 sm:py-10">
      <div className="mb-6 flex flex-wrap items-center justify-between gap-3">
        <Link href="/pricing" className="inline-flex items-center gap-1.5 text-sm font-semibold text-muted transition hover:text-ink">
          <ArrowLeft className="h-4 w-4" /> Back to offers
        </Link>
        <div className="flex items-center gap-2 text-[11px] font-semibold text-muted">
          <LockKeyhole className="h-3.5 w-3.5 text-brand" />
          Secure checkout · server-verified totals
        </div>
      </div>

      <div className="grid items-start gap-8 lg:grid-cols-[0.92fr_1.08fr] xl:gap-12">
        {/* ------------------------------- LEFT PANEL ------------------------------- */}
        <section className="lg:sticky lg:top-24">
          <div className="flex items-center gap-2 text-[11px] font-bold uppercase tracking-[0.16em] text-brand">
            <CategoryIcon category={product.category} className="h-4 w-4" />
            {meta.label}
          </div>
          <h1 className="mt-3 text-balance font-display text-4xl font-extrabold leading-[1.05] tracking-[-0.045em] text-ink sm:text-[44px]">
            Start your
            <br />
            {product.name}.
          </h1>
          <p className="mt-4 max-w-lg text-[15px] leading-relaxed text-muted">{product.description}</p>

          <ul className="mt-6 space-y-2.5">
            {product.features.slice(0, 5).map((feature) => (
              <li key={feature} className="flex items-start gap-2.5 text-sm font-medium text-ink/90">
                <Check className="mt-0.5 h-4 w-4 shrink-0 text-brand" strokeWidth={2.5} />
                {feature}
              </li>
            ))}
          </ul>

          {/* Product interface preview (clearly illustrative) */}
          <div className="mt-8">
            <div className="relative overflow-hidden rounded-2xl border border-line bg-[#0B110D] p-1 shadow-[0_30px_60px_-30px_rgba(0,0,0,0.65)]">
              <div className="flex items-center justify-between border-b border-white/10 px-4 py-2.5">
                <div className="flex items-center gap-1.5">
                  <span className="h-2 w-2 rounded-full bg-[#F87171]/80" />
                  <span className="h-2 w-2 rounded-full bg-[#FBBF24]/80" />
                  <span className="h-2 w-2 rounded-full bg-[#64E83D]/80" />
                  <span className="ml-2 font-mono text-[9px] text-white/40">swappy.host / {product.category.toLowerCase()}</span>
                </div>
                <span className="rounded-full border border-[#64E83D]/30 bg-[#64E83D]/10 px-2 py-0.5 text-[8px] font-bold uppercase tracking-wider text-[#A6FF4D]">
                  Interface preview
                </span>
              </div>
              <div className="grid grid-cols-[62px_1fr] sm:grid-cols-[92px_1fr]">
                <div className="border-r border-white/10 p-2.5">
                  <div className="mb-3 h-6 w-6 rounded-lg bg-[#64E83D]" />
                  <div className="space-y-1.5">
                    <div className="h-5 rounded-md bg-[#64E83D]/90" />
                    <div className="h-1.5 w-9 rounded-full bg-white/15" />
                    <div className="ml-2.5 h-1.5 w-6 rounded-full bg-white/10" />
                    <div className="h-1.5 w-8 rounded-full bg-white/15" />
                    <div className="ml-2.5 h-1.5 w-7 rounded-full bg-white/10" />
                  </div>
                </div>
                <div className="p-3.5 sm:p-4">
                  <div className="flex items-center justify-between">
                    <div>
                      <p className="font-display text-xs font-bold text-white">{product.name} — {config?.name ?? 'Standard'}</p>
                      <p className="mt-0.5 text-[9px] text-white/40">{location || 'Global'} · {os || 'Default OS'}</p>
                    </div>
                    <span className="inline-flex items-center gap-1 rounded-full bg-[#64E83D]/15 px-2 py-0.5 text-[8px] font-bold text-[#A6FF4D]">
                      <span className="h-1 w-1 rounded-full bg-[#A6FF4D]" /> Preview
                    </span>
                  </div>
                  <div className="mt-3 grid grid-cols-3 gap-2">
                    {[
                      { icon: <Cpu className="h-3 w-3" />, label: 'CPU', value: `${config?.cpuCores ?? 0} vCPU` },
                      { icon: <MemoryStick className="h-3 w-3" />, label: 'Memory', value: `${mbToGb(config?.memoryMb ?? 0)} GB` },
                      { icon: <HardDrive className="h-3 w-3" />, label: 'Storage', value: `${mbToGb(config?.diskMb ?? 0)} GB` },
                    ].map((item) => (
                      <div key={item.label} className="rounded-lg border border-white/10 bg-white/[0.03] p-2">
                        <div className="flex items-center gap-1 text-[8px] font-bold uppercase tracking-wider text-white/40">
                          <span className="text-[#A6FF4D]">{item.icon}</span> {item.label}
                        </div>
                        <div className="mt-0.5 text-[11px] font-bold text-white">{item.value}</div>
                      </div>
                    ))}
                  </div>
                  <div className="mt-2.5 rounded-lg border border-white/10 bg-white/[0.03] p-2.5">
                    <div className="flex items-center justify-between text-[8px] font-bold uppercase tracking-wider text-white/40">
                      <span>Activity view</span>
                      <span className="inline-flex items-center gap-1 text-[#A6FF4D]"><Zap className="h-2.5 w-2.5" /> Sample</span>
                    </div>
                    <div className="mt-2 flex h-14 items-end gap-1 sm:gap-1.5">
                      {[34, 52, 41, 66, 48, 72, 58, 80, 46, 62, 54, 74, 60, 86, 68, 56, 78, 64].map((height, index) => (
                        <span key={index} className="flex-1 rounded-t-sm bg-gradient-to-t from-[#64E83D]/30 to-[#A6FF4D]" style={{ height: `${height}%` }} />
                      ))}
                    </div>
                  </div>
                  <div className="mt-2.5 font-mono text-[9px] leading-relaxed text-white/45">
                    <p><span className="text-[#A6FF4D]">$</span> {product.category === 'RDP' || product.category === 'WINDOWS_VPS' ? 'mstsc /v: your-server.swappy.host' : product.category === 'MINECRAFT' || product.category === 'GAME_SERVER' ? 'console > say Welcome to your new server' : 'systemctl status swappy-agent'}</p>
                    <p className="text-white/25">Illustration only — live metrics come from your connected provider.</p>
                  </div>
                </div>
              </div>
            </div>
          </div>

          <div className="mt-7 flex items-start gap-3 rounded-2xl border border-line bg-card p-4 shadow-soft">
            <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-brand-soft text-brand"><ShieldCheck className="h-4.5 w-4.5" /></span>
            <div>
              <p className="text-sm font-bold text-ink">
                {product.fulfillment === 'AUTOMATED'
                  ? product.automatedReady
                    ? 'Automated game panel provisioning'
                    : 'Setup pending'
                  : 'Provisioned carefully by our team'}
              </p>
              <p className="mt-0.5 text-xs leading-relaxed text-muted">
                {product.fulfillment === 'AUTOMATED'
                  ? product.automatedReady
                    ? 'After payment is verified, your panel user and server are created through the Application API. No manual setup needed.'
                    : 'This game product opens for ordering after an administrator finishes connecting the game panel and location.'
                  : 'VPS, RDP, dedicated and custom services are set up by our engineers after payment. You will see live status and credentials in My Services.'}
              </p>
            </div>
          </div>

          <div className="mt-5 flex flex-wrap items-center gap-x-5 gap-y-2 text-[11px] font-semibold text-muted">
            <span className="inline-flex items-center gap-1.5"><LockKeyhole className="h-3.5 w-3.5 text-brand" /> Server-side payment verification</span>
            <span className="inline-flex items-center gap-1.5"><BadgeCheck className="h-3.5 w-3.5 text-brand" /> Invoice in your chosen currency</span>
            <span className="inline-flex items-center gap-1.5"><Ticket className="h-3.5 w-3.5 text-brand" /> Ticket support</span>
          </div>

          <div className="mt-4 flex flex-wrap items-center gap-2 text-[10px] font-bold uppercase tracking-wider text-muted">
            <span className="rounded-lg border border-line bg-card px-2.5 py-1.5">UPI</span>
            <span className="rounded-lg border border-line bg-card px-2.5 py-1.5">Crypto</span>
            <span className="rounded-lg border border-line bg-card px-2.5 py-1.5">Wallet</span>
            <span className="normal-case tracking-normal text-muted/70">Enabled methods are shown at checkout.</span>
          </div>
        </section>

        {/* ------------------------------- RIGHT PANEL ------------------------------ */}
        <section className="min-w-0">
          {step === 'paying' && instructions ? (
            <PaymentPanel
              instructions={instructions}
              productName={product.name}
              remainingLabel={remainingLabel}
              terminal={paymentTerminal}
              notice={paymentNotice}
              checking={checking}
              copied={copied}
              onCopy={copyOrderNumber}
              onCheck={() => void checkPayment()}
              onBack={() => {
                setStep('configure');
                setInstructions(null);
                setPaymentNotice(null);
              }}
              onNewAttempt={() => {
                setStep('configure');
                setInstructions(null);
                setPaymentNotice(null);
              }}
              displayCurrency={quote?.currency ?? instructions.currency}
              orderTotal={quote?.total ?? instructions.amount}
            />
          ) : (
            <div className="card-base overflow-hidden">
              {/* selected plan header */}
              <div className="border-b border-line p-5 sm:p-6">
                <div className="flex items-start justify-between gap-3">
                  <div>
                    <div className="eyebrow mb-1.5">Selected plan</div>
                    <h2 className="font-display text-xl font-bold tracking-tight text-ink">{product.name}</h2>
                    <p className="mt-1 text-sm text-muted">{product.tagline}</p>
                  </div>
                  <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl border border-brand/20 bg-brand-soft text-brand">
                    <CategoryIcon category={product.category} className="h-5 w-5" />
                  </span>
                </div>
                <div className="mt-4">
                  <label className="field-label" htmlFor="checkout-product">Change product</label>
                  <div className="relative">
                    <select
                      id="checkout-product"
                      className="input-base appearance-none pr-9 font-semibold"
                      value={productSlug}
                      onChange={(event) => selectProduct(event.target.value)}
                      disabled={busy}
                    >
                      {products.map((item) => (
                        <option key={item.id} value={item.slug}>
                          {CATEGORIES[item.category as ProductCategoryCode]?.label ?? item.category} — {item.name}
                        </option>
                      ))}
                    </select>
                    <ChevronDown className="pointer-events-none absolute right-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted" />
                  </div>
                </div>
                {!product.automatedReady && (
                  <div className="mt-4 flex items-start gap-2.5 rounded-xl border border-warning/30 bg-warning/10 px-3.5 py-3 text-xs leading-relaxed text-warning">
                    <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
                    <span>Ordering for this game product is not open yet. An administrator must finish connecting the game panel and location. You can still review pricing and configuration.</span>
                  </div>
                )}
              </div>

              <div className="space-y-6 p-5 sm:p-6">
                {/* resource configuration */}
                <div>
                  <div className="mb-2.5 flex items-center justify-between gap-3">
                    <h3 className="text-sm font-bold text-ink">Resource configuration</h3>
                    <span className="text-[11px] text-muted">Pick the closest fit. You can upgrade later.</span>
                  </div>
                  <div className="grid gap-2 sm:grid-cols-2">
                    {product.configurations.map((option) => {
                      const selected = option.id === config?.id;
                      const delta = option.priceDeltaUsd;
                      return (
                        <button
                          key={option.id}
                          type="button"
                          aria-pressed={selected}
                          onClick={() => {
                            setConfigId(option.id);
                            setPendingOrderId(null);
                            setError(null);
                          }}
                          className={cn(
                            'relative rounded-xl border px-3.5 py-3 text-left transition-all duration-200 active:scale-[0.985]',
                            selected
                              ? 'border-brand bg-brand-soft shadow-[0_0_0_1px_rgb(var(--brand)/0.35)]'
                              : 'border-line bg-surface hover:border-brand/40 hover:bg-elevated/60'
                          )}
                        >
                          <div className="flex items-center justify-between gap-2">
                            <span className="text-sm font-bold text-ink">{option.name}</span>
                            <span className={cn('text-[11px] font-bold', delta > 0 ? 'text-ink' : 'text-brand')}>
                              {delta > 0 ? `+${formatMoney(delta * (rates[currency] || 1), currency)}/mo` : 'Included'}
                            </span>
                          </div>
                          <div className="mt-1.5 flex flex-wrap gap-x-2.5 gap-y-1 text-[11px] text-muted">
                            <span>{option.cpuCores} vCPU</span>
                            <span>·</span>
                            <span>{mbToGb(option.memoryMb)} GB RAM</span>
                            <span>·</span>
                            <span>{mbToGb(option.diskMb)} GB NVMe</span>
                            <span>·</span>
                            <span>{option.bandwidthTb} TB</span>
                          </div>
                          {selected && (
                            <span className="absolute -right-1.5 -top-1.5 flex h-5 w-5 items-center justify-center rounded-full bg-brand text-brand-ink shadow-sm">
                              <Check className="h-3 w-3" strokeWidth={3} />
                            </span>
                          )}
                        </button>
                      );
                    })}
                  </div>
                </div>

                {/* location + OS */}
                <div className="grid gap-4 sm:grid-cols-2">
                  <Field label="Server location" htmlFor="checkout-location">
                    <div className="relative">
                      <select
                        id="checkout-location"
                        className="input-base appearance-none pr-9"
                        value={location}
                        onChange={(event) => {
                          setLocation(event.target.value);
                          setPendingOrderId(null);
                        }}
                        disabled={busy}
                      >
                        {product.locations.map((option) => (
                          <option key={option} value={option}>{option}</option>
                        ))}
                      </select>
                      <ChevronDown className="pointer-events-none absolute right-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted" />
                    </div>
                  </Field>
                  <Field
                    label={product.category === 'MINECRAFT' || product.category === 'GAME_SERVER' ? 'Game / egg type' : 'Operating system'}
                    htmlFor="checkout-os"
                  >
                    <div className="relative">
                      <select
                        id="checkout-os"
                        className="input-base appearance-none pr-9"
                        value={os}
                        onChange={(event) => {
                          setOs(event.target.value);
                          setPendingOrderId(null);
                        }}
                        disabled={busy}
                      >
                        {product.operatingSystems.map((option) => (
                          <option key={option} value={option}>{option}</option>
                        ))}
                      </select>
                      <ChevronDown className="pointer-events-none absolute right-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted" />
                    </div>
                  </Field>
                  {(product.category === 'MINECRAFT' || product.category === 'GAME_SERVER') && (
                    <Field
                      label="Game version (optional)"
                      hint="For Minecraft eggs that support MINECRAFT_VERSION. Leave empty to use the egg default."
                      htmlFor="checkout-version"
                      className="sm:col-span-2"
                    >
                      <input
                        id="checkout-version"
                        className="input-base"
                        placeholder="e.g. 1.21.4 or latest"
                        value={gameVersion}
                        maxLength={30}
                        onChange={(event) => {
                          setGameVersion(event.target.value);
                          setPendingOrderId(null);
                        }}
                        disabled={busy}
                      />
                    </Field>
                  )}
                </div>

                {/* billing cycle */}
                <div>
                  <h3 className="mb-2.5 text-sm font-bold text-ink">Billing period</h3>
                  <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
                    {BILLING_CYCLE_CODES.map((code) => {
                      const discount = product.billingDiscounts?.[code] ?? 0;
                      const selected = cycle === code;
                      return (
                        <button
                          key={code}
                          type="button"
                          aria-pressed={selected}
                          onClick={() => {
                            setCycle(code);
                            setPendingOrderId(null);
                            setError(null);
                          }}
                          className={cn(
                            'relative rounded-xl border px-3 py-2.5 text-left transition-all active:scale-[0.98]',
                            selected ? 'border-brand bg-brand-soft' : 'border-line bg-surface hover:border-brand/40'
                          )}
                        >
                          <span className="block text-sm font-bold text-ink">{BILLING_CYCLES[code].label}</span>
                          <span className={cn('mt-0.5 block text-[10px] font-semibold', discount > 0 ? 'text-brand' : 'text-muted')}>
                            {discount > 0 ? `Save ${discount}%` : 'Standard'}
                          </span>
                        </button>
                      );
                    })}
                  </div>
                </div>

                {/* pricing profiles: exactly five configurable tiers; server recalculates every price */}
                {tiers.length > 0 && (
                  <div>
                    <div className="mb-2.5 flex items-center justify-between gap-3">
                      <h3 className="text-sm font-bold text-ink">Pricing profile <span className="font-normal text-muted">· your eligible plans</span></h3>
                      <span className="text-[10px] font-semibold uppercase tracking-wider text-muted">Verified on server</span>
                    </div>
                    <div className="grid grid-cols-2 gap-2 sm:grid-cols-3">
                      {productTiers.map((tier) => {
                        const selected = selectedTier?.id === tier.id;
                        const pct = Math.round((1 - tier.multiplier) * 100);
                        return (
                          <button
                            key={tier.id}
                            type="button"
                            aria-pressed={selected}
                            disabled={!tier.eligible || busy}
                            title={!tier.eligible ? tier.reason ?? 'Not available for your account.' : tier.description}
                            onClick={() => {
                              if (!tier.eligible) return;
                              setTierId(tier.id);
                              setPendingOrderId(null);
                              setError(null);
                            }}
                            className={cn(
                              'relative rounded-xl border px-3 py-3 text-left transition-all active:scale-[0.98]',
                              selected
                                ? 'border-brand bg-brand-soft shadow-[0_0_0_1px_rgb(var(--brand)/0.35)]'
                                : tier.eligible
                                  ? 'border-line bg-surface hover:border-brand/40'
                                  : 'cursor-not-allowed border-line/70 bg-surface/40 opacity-55'
                            )}
                          >
                            <span className="flex items-center gap-1.5">
                              <span className="h-2 w-2 shrink-0 rounded-full" style={{ backgroundColor: tier.color }} />
                              <span className="truncate text-sm font-bold text-ink">{tier.name}</span>
                            </span>
                            <span className={cn('mt-1 block text-[11px] font-semibold', pct > 0 ? 'text-brand' : pct < 0 ? 'text-warning' : 'text-muted')}>
                              {pct > 0 ? `${pct}% off base` : pct < 0 ? `${Math.abs(pct)}% adjustment` : 'Standard price'}
                            </span>
                            <span className="mt-1 block text-[10px] leading-snug text-muted">
                              {tier.eligible ? tier.description : tier.reason ?? 'Not available yet'}
                            </span>
                            {selected && (
                              <span className="absolute -right-1.5 -top-1.5 flex h-5 w-5 items-center justify-center rounded-full bg-brand text-brand-ink shadow-sm">
                                <Check className="h-3 w-3" strokeWidth={3} />
                              </span>
                            )}
                          </button>
                        );
                      })}
                    </div>
                    {selectedTier && (
                      <div className="mt-2.5 rounded-xl border border-line bg-elevated/40 px-3.5 py-2.5 text-[11px] leading-relaxed text-muted">
                        <strong className="text-ink">{selectedTier.name}:</strong> {selectedTier.description}
                        {selectedTier.benefits.length > 0 && <> · {selectedTier.benefits.join(' · ')}</>}
                        {selectedTier.featureLimits.length > 0 && <span className="mt-1 block">Limits: {selectedTier.featureLimits.join(' · ')}</span>}
                      </div>
                    )}
                  </div>
                )}

                {/* add-ons */}
                {product.addons.length > 0 && (
                  <div>
                    <h3 className="mb-2.5 text-sm font-bold text-ink">Add-ons <span className="font-normal text-muted">· optional, billed per month</span></h3>
                    <div className="space-y-2">
                      {product.addons.map((addon) => {
                        const checked = addonIds.includes(addon.id);
                        return (
                          <label
                            key={addon.id}
                            className={cn(
                              'flex cursor-pointer items-start gap-3 rounded-xl border px-3.5 py-3 transition-all',
                              checked ? 'border-brand/50 bg-brand-soft/60' : 'border-line bg-surface hover:border-brand/30'
                            )}
                          >
                            <input
                              type="checkbox"
                              className="mt-0.5 h-4 w-4 accent-[rgb(var(--brand))]"
                              checked={checked}
                              onChange={(event) => {
                                setAddonIds((current) =>
                                  event.target.checked ? [...current, addon.id] : current.filter((id) => id !== addon.id)
                                );
                                setPendingOrderId(null);
                              }}
                              disabled={busy}
                            />
                            <span className="min-w-0 flex-1">
                              <span className="block text-sm font-bold text-ink">{addon.name}</span>
                              {addon.description && <span className="mt-0.5 block text-xs leading-relaxed text-muted">{addon.description}</span>}
                            </span>
                            <span className="shrink-0 text-xs font-bold text-ink">+{formatMoney(addon.priceUsd * (rates[currency] || 1), currency)}<span className="font-normal text-muted">/mo</span></span>
                          </label>
                        );
                      })}
                    </div>
                  </div>
                )}

                {/* coupon + currency */}
                <div className="grid gap-4 sm:grid-cols-2">
                  <Field label="Coupon code" htmlFor="checkout-coupon" error={couponMessage?.type === 'error' ? couponMessage.text : undefined}>
                    {coupon ? (
                      <div className="flex items-center justify-between gap-2 rounded-xl border border-brand/40 bg-brand-soft px-3.5 py-2.5">
                        <span className="inline-flex items-center gap-2 text-sm font-bold text-ink">
                          <Ticket className="h-4 w-4 text-brand" /> {coupon.code}
                        </span>
                        <button type="button" onClick={removeCoupon} className="text-xs font-bold text-muted underline-offset-2 hover:text-ink hover:underline">
                          Remove
                        </button>
                      </div>
                    ) : (
                      <div className="flex gap-2">
                        <input
                          id="checkout-coupon"
                          className="input-base uppercase placeholder:normal-case"
                          placeholder="Enter code"
                          value={couponInput}
                          onChange={(event) => setCouponInput(event.target.value.toUpperCase())}
                          onKeyDown={(event) => {
                            if (event.key === 'Enter') {
                              event.preventDefault();
                              void applyCoupon();
                            }
                          }}
                          disabled={busy || couponBusy}
                        />
                        <Button type="button" variant="secondary" size="md" onClick={() => void applyCoupon()} disabled={couponBusy || !couponInput.trim()} className="shrink-0">
                          {couponBusy ? 'Checking…' : 'Apply'}
                        </Button>
                      </div>
                    )}
                  </Field>
                  <Field label="Display currency" hint="Charged once per order. Never changed silently." htmlFor="checkout-currency">
                    <div className="relative">
                      <select
                        id="checkout-currency"
                        className="input-base appearance-none pr-9 font-semibold"
                        value={currency}
                        onChange={(event) => changeCurrency(event.target.value as CurrencyCode)}
                        disabled={busy}
                      >
                        {CURRENCY_CODES.map((code) => (
                          <option key={code} value={code}>
                            {code} — {CURRENCIES[code].name} ({CURRENCIES[code].symbol})
                          </option>
                        ))}
                      </select>
                      <ChevronDown className="pointer-events-none absolute right-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted" />
                    </div>
                  </Field>
                </div>

                {/* payment method */}
                <div>
                  <div className="mb-2.5 flex items-center justify-between gap-3">
                    <h3 className="text-sm font-bold text-ink">Payment method</h3>
                    {viewer.loggedIn && (
                      <span className="text-[11px] text-muted">Wallet balance: <strong className="text-ink">{formatMoney(viewer.walletBalanceUsd, 'USD')}</strong></span>
                    )}
                  </div>
                  {enabledMethods.length === 0 ? (
                    <div className="flex items-start gap-2.5 rounded-xl border border-warning/30 bg-warning/10 px-3.5 py-3 text-xs leading-relaxed text-warning">
                      <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
                      <span>
                        No payment methods are available right now. An administrator must configure the payment providers
                        {viewer.loggedIn ? ' (wallet payments also need a funded wallet).' : '. Sign in to use wallet balance.'}
                      </span>
                    </div>
                  ) : (
                    <div className="space-y-2">
                      {enabledMethods.map((code) => {
                        const item = METHOD_META[code];
                        const selected = method === code;
                        const Icon = item.icon;
                        const short = code === 'wallet' && quote && viewer.walletBalanceUsd + 0.005 < quote.baseTotalUsd;
                        return (
                          <button
                            key={code}
                            type="button"
                            aria-pressed={selected}
                            onClick={() => {
                              setMethod(code);
                              setError(null);
                            }}
                            className={cn(
                              'flex w-full items-start gap-3 rounded-xl border px-3.5 py-3 text-left transition-all active:scale-[0.99]',
                              selected ? 'border-brand bg-brand-soft shadow-[0_0_0_1px_rgb(var(--brand)/0.35)]' : 'border-line bg-surface hover:border-brand/40'
                            )}
                          >
                            <span className={cn('mt-0.5 flex h-8 w-8 shrink-0 items-center justify-center rounded-lg border', selected ? 'border-brand/30 bg-card text-brand' : 'border-line bg-card text-muted')}>
                              <Icon className="h-4 w-4" />
                            </span>
                            <span className="min-w-0 flex-1">
                              <span className="flex flex-wrap items-center gap-2 text-sm font-bold text-ink">
                                {item.title}
                                <span className="rounded-full border border-line bg-elevated px-2 py-0.5 text-[9px] font-bold uppercase tracking-wider text-muted">{item.tag}</span>
                              </span>
                              <span className="mt-0.5 block text-xs leading-relaxed text-muted">{item.description}</span>
                              {short && (
                                <span className="mt-1 block text-[11px] font-semibold text-warning">Wallet balance is short for this order. Top up or pick another method.</span>
                              )}
                            </span>
                            <span className={cn('mt-1 flex h-4 w-4 shrink-0 items-center justify-center rounded-full border', selected ? 'border-brand bg-brand text-brand-ink' : 'border-line')}>
                              {selected && <Check className="h-2.5 w-2.5" strokeWidth={3.5} />}
                            </span>
                          </button>
                        );
                      })}
                    </div>
                  )}
                  {(gateways.maintenance?.famgateway || gateways.maintenance?.nowpayments) && (
                    <div className="mt-2.5 space-y-2">
                      {gateways.maintenance?.famgateway && (
                        <p role="status" className="flex items-start gap-2 rounded-xl border border-warning/30 bg-warning/10 px-3.5 py-2.5 text-xs leading-relaxed text-warning">
                          <AlertCircle className="mt-0.5 h-3.5 w-3.5 shrink-0" /> {gateways.maintenance.famgateway}
                        </p>
                      )}
                      {gateways.maintenance?.nowpayments && (
                        <p role="status" className="flex items-start gap-2 rounded-xl border border-warning/30 bg-warning/10 px-3.5 py-2.5 text-xs leading-relaxed text-warning">
                          <AlertCircle className="mt-0.5 h-3.5 w-3.5 shrink-0" /> {gateways.maintenance.nowpayments}
                        </p>
                      )}
                    </div>
                  )}
                </div>

                {/* Settlement disclosure */}
                {settlement && quote && method && (
                  <div className="rounded-xl border border-line bg-elevated/60 px-4 py-3.5">
                    <div className="flex items-start gap-2.5">
                      <Info className="mt-0.5 h-4 w-4 shrink-0 text-brand" />
                      <div className="min-w-0 text-xs leading-relaxed text-muted">
                        {method === 'famgateway' ? (
                          <>
                            <p>
                              <strong className="text-ink">Settlement: {formatMoney(settlement.amount, 'INR')} via UPI.</strong>{' '}
                              FamGateway settles payments in INR.
                              {quote.currency !== 'INR'
                                ? ` Your order and invoice stay in ${quote.currency}. The INR amount is converted from the USD base total at the effective rate of ₹${rates.INR?.toFixed(2)} per USD, shown before you pay.`
                                : ' Your order, invoice and payment are all in INR.'}
                            </p>
                          </>
                        ) : method === 'nowpayments' ? (
                          <p>
                            <strong className="text-ink">Settlement: {formatMoney(settlement.amount, 'USD')} in cryptocurrency.</strong>{' '}
                            NOWPayments invoices are denominated in USD. You will choose a coin on the hosted invoice.
                            {quote.currency !== 'USD'
                              ? ` Your order and invoice stay in ${quote.currency}; the USD amount is converted from the USD base total at 1 USD = ${quote.currency} ${rates[quote.currency]?.toFixed(2)}.`
                              : ' Your order, invoice and payment are all in USD.'}
                          </p>
                        ) : (
                          <p>
                            <strong className="text-ink">{formatMoney(settlement.amount, 'USD')} will be deducted from your wallet.</strong>{' '}
                            Wallet balances are held in USD. Your invoice stays in {quote.currency}.
                          </p>
                        )}
                      </div>
                    </div>
                  </div>
                )}

                {/* Summary */}
                {quote ? (
                  <div className="rounded-2xl border border-line bg-elevated/50 p-4 sm:p-5">
                    <h3 className="flex items-center gap-2 font-display text-base font-bold text-ink">
                      <ShoppingBag className="h-4 w-4 text-brand" /> Order summary
                    </h3>
                    <div className="mt-3.5 space-y-2.5">
                      {quote.lines.map((line, index) => (
                        <div key={index} className="flex items-start justify-between gap-4 text-sm">
                          <div className="min-w-0">
                            <p className="font-semibold text-ink">{line.label}</p>
                            {line.detail && <p className="text-[11px] text-muted">{line.detail}</p>}
                          </div>
                          <span className="shrink-0 font-semibold text-ink">{formatMoney(line.amount, currency)}</span>
                        </div>
                      ))}
                    </div>
                    <div className="mt-4 space-y-1.5 border-t border-line pt-3.5 text-sm">
                      {quote.tierName ? (
                        <>
                          <Row label="Original price" value={formatMoney(quote.originalSubtotal, currency)} />
                          {quote.tierSaving > 0 && <Row label={`${quote.tierName} pricing`} value={`−${formatMoney(quote.tierSaving, currency)}`} accent />}
                          {quote.tierSaving < 0 && <Row label={`${quote.tierName} pricing adjustment`} value={`+${formatMoney(Math.abs(quote.tierSaving), currency)}`} />}
                          <Row label={`${quote.tierName} price`} value={formatMoney(quote.subtotal, currency)} />
                        </>
                      ) : (
                        <Row label="Subtotal" value={formatMoney(quote.subtotal, currency)} />
                      )}
                      {quote.discount > 0 && <Row label={`Discount${quote.couponCode ? ` (${quote.couponCode})` : ''}`} value={`−${formatMoney(quote.discount, currency)}`} accent />}
                      {quote.tax > 0 && <Row label={`Tax (${taxPercent}%)`} value={formatMoney(quote.tax, currency)} />}
                      <div className="flex items-center justify-between border-t border-line pt-3">
                        <span className="font-display text-base font-bold text-ink">Total due today</span>
                        <span className="font-display text-2xl font-extrabold tracking-[-0.03em] text-ink">{formatMoney(quote.total, currency)}</span>
                      </div>
                      {quote.months > 1 && (
                        <p className="text-right text-[11px] text-muted">
                          {formatMoney(quote.total / quote.months, currency)} per month · billed every {quote.months} months
                        </p>
                      )}
                    </div>
                  </div>
                ) : (
                  <div className="rounded-xl border border-danger/30 bg-danger/10 px-4 py-3 text-sm text-danger">{quoteResult.error}</div>
                )}

                {error && (
                  <div role="alert" className="flex items-start gap-2.5 rounded-xl border border-danger/30 bg-danger/10 px-4 py-3 text-sm text-danger">
                    <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
                    <span>{error}</span>
                  </div>
                )}

                {viewer.loggedIn && !viewer.emailVerified && (
                  <div className="flex items-start gap-2.5 rounded-xl border border-warning/30 bg-warning/10 px-4 py-3 text-xs leading-relaxed text-warning">
                    <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
                    <span>Your email is not verified yet. Verify it before placing an order. Check your inbox for the link, or resend it from your profile.</span>
                  </div>
                )}

                {/* Primary action */}
                {viewer.loggedIn ? (
                  <Button
                    type="button"
                    size="lg"
                    onClick={() => void handlePay()}
                    disabled={busy || !canOrder || !method || enabledMethods.length === 0}
                    className="h-14 w-full rounded-2xl text-base"
                  >
                    {busy ? (
                      <>
                        <RefreshCw className="h-4 w-4 animate-spin" /> Preparing your order…
                      </>
                    ) : (
                      <>
                        <LockKeyhole className="h-4 w-4" />
                        {pendingOrderId ? 'Retry payment' : 'Confirm and Pay'}
                        {quote && <span className="ml-1 opacity-80">· {formatMoney(quote.total, currency)}</span>}
                        <ArrowRight className="h-4 w-4" />
                      </>
                    )}
                  </Button>
                ) : (
                  <Link
                    href={`/login?next=${encodeURIComponent(`/checkout?product=${product.slug}&cycle=${cycle}&currency=${currency}`)}`}
                    className={buttonClass('primary', 'lg', 'h-14 w-full rounded-2xl text-base')}
                  >
                    Sign in to continue
                    <ArrowRight className="h-4 w-4" />
                  </Link>
                )}

                <p className="text-center text-[11px] leading-relaxed text-muted">
                  By confirming, you agree to the <Link href="/legal/terms" className="underline underline-offset-2 hover:text-ink">Terms of Service</Link> and{' '}
                  <Link href="/legal/refunds" className="underline underline-offset-2 hover:text-ink">Refund Policy</Link>. Services activate only after payment is verified on the server.
                </p>
              </div>
            </div>
          )}
        </section>
      </div>
    </div>
  );
}

function Row({ label, value, accent = false }: { label: string; value: string; accent?: boolean }) {
  return (
    <div className="flex items-center justify-between gap-4">
      <span className="text-muted">{label}</span>
      <span className={cn('font-semibold', accent ? 'text-brand' : 'text-ink')}>{value}</span>
    </div>
  );
}

function PaymentPanel({
  instructions,
  productName,
  remainingLabel,
  terminal,
  notice,
  checking,
  copied,
  onCopy,
  onCheck,
  onBack,
  onNewAttempt,
  displayCurrency,
  orderTotal,
}: {
  instructions: PaymentInstructions;
  productName: string;
  remainingLabel: string | null;
  terminal: boolean;
  notice: string | null;
  checking: boolean;
  copied: boolean;
  onCopy: () => void;
  onCheck: () => void;
  onBack: () => void;
  onNewAttempt: () => void;
  displayCurrency: CurrencyCode;
  orderTotal: number;
}) {
  const isFam = instructions.gateway === 'famgateway';
  const isCrypto = instructions.gateway === 'nowpayments';
  const differentCurrency = displayCurrency !== instructions.settlementCurrency;
  const { soundEnabled, setSoundEnabled, highlight, soundBlocked } = useInvoicePaymentExperience({ paymentId: instructions.paymentId, active: true });
  const [copyField, setCopyField] = useState<'address' | 'amount' | null>(null);
  const copyText = async (field: 'address' | 'amount', value: string) => {
    try {
      await navigator.clipboard.writeText(value);
      setCopyField(field);
      window.setTimeout(() => setCopyField((current) => (current === field ? null : current)), 1800);
    } catch {
      /* clipboard may be unavailable; the value stays visible for manual copy */
    }
  };
  const methodLabel = isFam ? 'UPI (INR)' : isCrypto ? 'Cryptocurrency (USD)' : 'Swappy Wallet';
  return (
    <div id={PAYMENT_DETAILS_ID} className={cn('card-base scroll-mt-24 overflow-hidden', highlight && 'payment-highlight')}>
      <div className="border-b border-line p-5 sm:p-6">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <div className="eyebrow mb-1.5"><span className="eyebrow-dot" /> Secure payment</div>
            <h2 className="font-display text-xl font-bold tracking-tight text-ink">Complete your payment</h2>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <Badge variant="outline" className="font-mono">Order {instructions.orderNumber}</Badge>
            <button
              type="button"
              onClick={() => setSoundEnabled(!soundEnabled)}
              aria-pressed={soundEnabled}
              aria-label={soundEnabled ? 'Turn payment sound off' : 'Turn payment sound on'}
              className="inline-flex min-h-[36px] items-center gap-1.5 rounded-lg border border-line bg-card px-2.5 text-[11px] font-bold text-muted transition hover:border-brand/40 hover:text-ink"
            >
              {soundEnabled ? <Volume2 className="h-3.5 w-3.5 text-brand" /> : <VolumeX className="h-3.5 w-3.5" />}
              Sound {soundEnabled ? 'on' : 'off'}
            </button>
          </div>
        </div>
        <div role="status" className="mt-4 flex items-start gap-2.5 rounded-xl border border-brand/30 bg-brand-soft/60 px-3.5 py-3 text-xs leading-relaxed text-ink">
          <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-brand" />
          <span><strong className="font-bold">Invoice created.</strong> Your payment details are ready below. Follow the instructions to complete payment; the service activates only after the provider confirms it on our server.</span>
        </div>
        <dl className="mt-4 grid grid-cols-2 gap-3 rounded-xl border border-line bg-elevated/40 p-3.5 text-[11px] sm:grid-cols-3">
          <div><dt className="font-bold uppercase tracking-wider text-muted">Invoice number</dt><dd className="mt-0.5 break-all font-mono font-bold text-ink">{instructions.invoiceNumber ?? 'Pending'}</dd></div>
          <div><dt className="font-bold uppercase tracking-wider text-muted">Order reference</dt><dd className="mt-0.5 break-all font-mono font-bold text-ink">{instructions.orderNumber}</dd></div>
          <div><dt className="font-bold uppercase tracking-wider text-muted">Product</dt><dd className="mt-0.5 font-bold text-ink">{productName}</dd></div>
          <div><dt className="font-bold uppercase tracking-wider text-muted">Total</dt><dd className="mt-0.5 font-bold text-ink">{formatMoney(orderTotal, displayCurrency)} <span className="font-normal text-muted">({displayCurrency})</span></dd></div>
          <div><dt className="font-bold uppercase tracking-wider text-muted">Method</dt><dd className="mt-0.5 font-bold text-ink">{methodLabel}</dd></div>
          <div><dt className="font-bold uppercase tracking-wider text-muted">Status</dt><dd className="mt-0.5 font-bold text-ink">{PAYMENT_STATUS_LABELS[instructions.status] ?? instructions.status}</dd></div>
          <div className="col-span-2 sm:col-span-3"><dt className="font-bold uppercase tracking-wider text-muted">Expiry</dt><dd className="mt-0.5 font-bold text-ink">{instructions.expiresAt ? `${formatDateTime(instructions.expiresAt)}${remainingLabel ? remainingLabel === '00:00' ? ' · expired' : ` · ${remainingLabel} remaining` : ''}` : 'No fixed expiry reported by the provider'}</dd></div>
        </dl>
      </div>

      <div className="space-y-5 p-5 sm:p-6">
        {soundBlocked && (
          <p className="rounded-xl border border-line bg-elevated/40 px-3.5 py-2.5 text-[11px] text-muted">Your browser blocked the confirmation sound. The highlighted payment details below are ready.</p>
        )}
        <div className="rounded-2xl border border-brand/30 bg-brand-soft/60 p-5 text-center">
          <p className="text-[11px] font-bold uppercase tracking-[0.16em] text-muted">Amount to pay in {instructions.settlementCurrency}</p>
          <p className="mt-2 font-display text-4xl font-extrabold tracking-[-0.04em] text-ink sm:text-5xl">
            {formatMoney(instructions.settlementAmount, instructions.settlementCurrency)}
          </p>
          <p className="mt-2 inline-flex items-center gap-1.5 rounded-full border border-line bg-card px-2.5 py-1 text-[10px] font-bold uppercase tracking-wider text-muted">
            Status: {PAYMENT_STATUS_LABELS[instructions.status] ?? instructions.status}
          </p>
          {differentCurrency && (
            <p className="mt-2 text-xs text-muted">
              Estimated conversion. Your order total is {formatMoney(orderTotal, displayCurrency)}. Settlement is in {instructions.settlementCurrency} at 1 USD = {instructions.settlementCurrency} {instructions.settlementExchangeRate.toFixed(2)}.
              {instructions.settlementRateFetchedAt ? ` Rate updated ${formatDateTime(instructions.settlementRateFetchedAt)}.` : ''}
              {' '}The final amount is the one shown on the provider invoice.
            </p>
          )}
        </div>

        {isFam && (
          <div className="flex flex-col items-center gap-4 sm:flex-row sm:items-start">
            {instructions.qrUrl ? (
              <div className="shrink-0 rounded-2xl border border-line bg-white p-3 shadow-soft">
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img
                  src={instructions.qrUrl}
                  alt={`UPI QR code for ${formatMoney(instructions.settlementAmount, 'INR')}`}
                  width={208}
                  height={208}
                  className="h-[196px] w-[196px] rounded-lg object-contain"
                />
              </div>
            ) : (
              <div className="flex h-[196px] w-[196px] shrink-0 items-center justify-center rounded-2xl border border-dashed border-line bg-elevated text-muted">
                <QrCode className="h-10 w-10" />
              </div>
            )}
            <div className="min-w-0 flex-1 space-y-3">
              <div>
                <h3 className="text-sm font-bold text-ink">Scan with any UPI app</h3>
                <p className="mt-1 text-xs leading-relaxed text-muted">
                  Open GPay, PhonePe, Paytm or your bank app, scan this QR and pay the exact amount. You can also open the FamGateway checkout page or use a UPI intent link.
                </p>
              </div>
              <div className="flex flex-col gap-2">
                {instructions.checkoutUrl && (
                  <a href={instructions.checkoutUrl} target="_blank" rel="noopener noreferrer" className={buttonClass('primary', 'md')}>
                    <ExternalLink className="h-4 w-4" /> Open checkout page
                  </a>
                )}
                {instructions.upiIntent && (
                  <a href={instructions.upiIntent} className={buttonClass('secondary', 'md')}>
                    <Smartphone className="h-4 w-4" /> Open UPI app
                  </a>
                )}
              </div>
              {instructions.paymentAddress && (
                <div className="rounded-xl border border-line bg-card p-3 text-xs">
                  <p className="text-[10px] font-bold uppercase tracking-wider text-muted">UPI payment address (from provider)</p>
                  <div className="mt-1 flex flex-wrap items-center gap-2">
                    <code className="break-all font-mono text-xs font-bold text-ink">{instructions.paymentAddress}</code>
                    <button type="button" onClick={() => void copyText('address', instructions.paymentAddress ?? '')} className="inline-flex items-center gap-1 rounded-lg border border-line px-2 py-1 text-[10px] font-bold text-muted transition hover:border-brand/40 hover:text-ink">
                      {copyField === 'address' ? <Check className="h-3 w-3 text-brand" /> : <Copy className="h-3 w-3" />} {copyField === 'address' ? 'Copied' : 'Copy address'}
                    </button>
                  </div>
                </div>
              )}
              {instructions.network && <p className="text-[11px] text-muted">Network / currency: <strong className="text-ink">{instructions.network}</strong></p>}
              <div className="flex flex-wrap items-center gap-3 text-[11px] text-muted">
                <button type="button" onClick={onCopy} className="inline-flex items-center gap-1.5 font-semibold text-muted hover:text-ink">
                  {copied ? <Check className="h-3.5 w-3.5 text-brand" /> : <Copy className="h-3.5 w-3.5" />}
                  {copied ? 'Copied' : 'Copy order number'}
                </button>
                <button type="button" onClick={() => void copyText('amount', String(instructions.settlementAmount))} className="inline-flex items-center gap-1.5 font-semibold text-muted hover:text-ink">
                  {copyField === 'amount' ? <Check className="h-3.5 w-3.5 text-brand" /> : <Copy className="h-3.5 w-3.5" />}
                  {copyField === 'amount' ? 'Copied' : 'Copy amount'}
                </button>
                {remainingLabel && (
                  <span className={cn('inline-flex items-center gap-1.5 font-semibold', remainingLabel === '00:00' ? 'text-danger' : 'text-muted')}>
                    <Clock className="h-3.5 w-3.5" /> {remainingLabel === '00:00' ? 'Session expired' : `Expires in ${remainingLabel}`}
                  </span>
                )}
              </div>
            </div>
          </div>
        )}

        {isCrypto && (
          <div className="rounded-2xl border border-line bg-elevated/50 p-5">
            <div className="flex items-start gap-3">
              <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-brand-soft text-brand"><Bitcoin className="h-5 w-5" /></span>
              <div className="min-w-0 flex-1">
                <h3 className="text-sm font-bold text-ink">Finish on the NOWPayments invoice</h3>
                <p className="mt-1 text-xs leading-relaxed text-muted">
                  Choose a coin such as BTC, ETH, USDT or LTC on the hosted invoice and send the exact amount shown. Your server activates only after NOWPayments confirms the payment by signed webhook. A coin network and deposit address are shown by the provider when available; this store never invents one.
                </p>
                {instructions.qrUrl && (
                  <div className="mt-3 inline-block rounded-2xl border border-line bg-white p-3 shadow-soft">
                    {/* eslint-disable-next-line @next/next/no-img-element */}
                    <img src={instructions.qrUrl} alt="Crypto payment QR code from the provider" width={180} height={180} loading="lazy" decoding="async" className="h-[180px] w-[180px] rounded-lg object-contain" />
                  </div>
                )}
                {instructions.paymentAddress && (
                  <div className="mt-3 rounded-xl border border-line bg-card p-3 text-xs">
                    <p className="text-[10px] font-bold uppercase tracking-wider text-muted">Payment address (from provider)</p>
                    <div className="mt-1 flex flex-wrap items-center gap-2">
                      <code className="break-all font-mono text-xs font-bold text-ink">{instructions.paymentAddress}</code>
                      <button type="button" onClick={() => void copyText('address', instructions.paymentAddress ?? '')} className="inline-flex items-center gap-1 rounded-lg border border-line px-2 py-1 text-[10px] font-bold text-muted transition hover:border-brand/40 hover:text-ink">
                        {copyField === 'address' ? <Check className="h-3 w-3 text-brand" /> : <Copy className="h-3 w-3" />} {copyField === 'address' ? 'Copied' : 'Copy address'}
                      </button>
                    </div>
                    {instructions.network && <p className="mt-2 text-[11px] text-muted">Network: <strong className="text-ink">{instructions.network}</strong></p>}
                  </div>
                )}
                {instructions.checkoutUrl && (
                  <a href={instructions.checkoutUrl} target="_blank" rel="noopener noreferrer" className={buttonClass('primary', 'md', 'mt-4')}>
                    <ExternalLink className="h-4 w-4" /> Open crypto checkout
                  </a>
                )}
                {remainingLabel && (
                  <p className="mt-3 inline-flex items-center gap-1.5 text-[11px] font-semibold text-muted">
                    <Clock className="h-3.5 w-3.5" /> {remainingLabel === '00:00' ? 'Invoice expired' : `Invoice expires in ${remainingLabel}`}
                  </p>
                )}
              </div>
            </div>
          </div>
        )}

        {!isFam && !isCrypto && (
          <div className="rounded-2xl border border-line bg-elevated/50 p-5 text-sm text-muted">
            We are confirming your payment. This page will update automatically.
          </div>
        )}

        {notice && (
          <div className="flex items-start gap-2.5 rounded-xl border border-warning/30 bg-warning/10 px-4 py-3 text-xs leading-relaxed text-warning" role="alert">
            <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
            <span>{notice}</span>
          </div>
        )}

        {!terminal && (
          <div className="flex items-start gap-3 rounded-xl border border-line bg-elevated/40 px-4 py-3">
            <span className="relative mt-1 flex h-2.5 w-2.5 shrink-0">
              <span className="absolute inline-flex h-full w-full animate-ping rounded-full bg-brand opacity-60" />
              <span className="relative inline-flex h-2.5 w-2.5 rounded-full bg-brand" />
            </span>
            <div className="text-xs leading-relaxed text-muted">
              <p className="font-bold text-ink">Waiting for verified payment</p>
              <p className="mt-0.5">This page checks the order status every 30 seconds. A browser success redirect alone never activates a service. Use the check button when you have paid.</p>
            </div>
          </div>
        )}

        <div className="flex flex-col gap-2.5 sm:flex-row">
          {!terminal ? (
            <Button type="button" size="lg" onClick={onCheck} disabled={checking} className="flex-1">
              {checking ? <RefreshCw className="h-4 w-4 animate-spin" /> : <RefreshCw className="h-4 w-4" />}
              {checking ? 'Checking with provider…' : "I've paid — check now"}
            </Button>
          ) : (
            <Button type="button" size="lg" onClick={onNewAttempt} className="flex-1">
              <RefreshCw className="h-4 w-4" /> Start a new payment attempt
            </Button>
          )}
          <Button type="button" variant="secondary" size="lg" onClick={onBack} disabled={checking}>
            <ArrowLeft className="h-4 w-4" /> Change method
          </Button>
        </div>

        <div className="flex flex-wrap items-center justify-center gap-x-4 gap-y-2 text-[11px] font-semibold text-muted">
          <span className="inline-flex items-center gap-1.5"><ShieldCheck className="h-3.5 w-3.5 text-brand" /> Server-to-server verification</span>
          <span className="inline-flex items-center gap-1.5"><LockKeyhole className="h-3.5 w-3.5 text-brand" /> API keys stay on the server</span>
          <span className="inline-flex items-center gap-1.5"><CheckCircle2 className="h-3.5 w-3.5 text-brand" /> Duplicate-safe settlement</span>
        </div>
      </div>
    </div>
  );
}
