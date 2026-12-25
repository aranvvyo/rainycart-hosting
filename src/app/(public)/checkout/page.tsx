import type { Metadata } from 'next';
import { CheckoutClient, type CheckoutGateways, type CheckoutViewer } from '@/components/checkout-client';
import { getViewer } from '@/lib/auth';
import { getCatalogProducts } from '@/lib/catalog';
import { BILLING_CYCLE_CODES, CURRENCY_CODES, type BillingCycleCode, type CurrencyCode } from '@/lib/constants';
import { getEffectiveRates } from '@/lib/currency';
import { prisma } from '@/lib/prisma';
import { getFamGatewayConfig, getNowPaymentsConfig, getTaxPercent } from '@/lib/settings';

export const dynamic = 'force-dynamic';
export const metadata: Metadata = {
  title: 'Secure Checkout',
  description: 'Configure your RainyCart server, choose your currency and pay securely with UPI, crypto or wallet balance.',
};

type SP = {
  product?: string;
  cycle?: string;
  currency?: string;
  config?: string;
  addons?: string;
  location?: string;
  os?: string;
};

export default async function CheckoutPage({ searchParams }: { searchParams: Promise<SP> }) {
  const params = await searchParams;
  const [products, ratesResult, taxPercent, fam, nowpayments, viewer] = await Promise.all([
    getCatalogProducts(),
    getEffectiveRates(),
    getTaxPercent(),
    getFamGatewayConfig(),
    getNowPaymentsConfig(),
    getViewer(),
  ]);
  const wallet = viewer ? await prisma.wallet.findUnique({ where: { userId: viewer.id } }) : null;

  const requestedCycle = (params.cycle ?? '').toUpperCase() as BillingCycleCode;
  const initialCycle: BillingCycleCode = BILLING_CYCLE_CODES.includes(requestedCycle) ? requestedCycle : 'MONTHLY';
  const requestedCurrency = (params.currency ?? '').toUpperCase() as CurrencyCode;
  const initialCurrency = CURRENCY_CODES.includes(requestedCurrency) ? requestedCurrency : null;

  const gateways: CheckoutGateways = {
    famgateway: fam.enabled && fam.configured,
    nowpayments: nowpayments.enabled && nowpayments.configured,
    wallet: Boolean(viewer),
  };
  const viewerData: CheckoutViewer = {
    loggedIn: Boolean(viewer),
    emailVerified: Boolean(viewer?.emailVerifiedAt),
    name: viewer?.name ?? '',
    email: viewer?.email ?? '',
    walletBalanceUsd: wallet ? Number(wallet.balanceUsd) : 0,
  };

  return (
    <CheckoutClient
      products={products}
      initialProductSlug={params.product}
      initialCycle={initialCycle}
      initialCurrency={initialCurrency}
      initialConfigId={params.config ?? null}
      initialAddonIds={params.addons ? params.addons.split(',').filter(Boolean) : []}
      initialLocation={params.location ?? null}
      initialOs={params.os ?? null}
      taxPercent={taxPercent}
      gateways={gateways}
      viewer={viewerData}
      key={viewer?.id ?? 'guest'}
    />
  );
}
