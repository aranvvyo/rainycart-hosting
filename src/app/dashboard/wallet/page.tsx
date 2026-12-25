import { redirect } from 'next/navigation';
import type { Metadata } from 'next';
import { Info, Wallet } from 'lucide-react';
import { Stagger } from '@/components/motion';
import { WalletTopupClient } from '@/components/wallet-topup-client';
import { PageHeader } from '@/components/ui';
import { getViewer } from '@/lib/auth';
import type { CurrencyCode } from '@/lib/constants';
import { getEffectiveRates } from '@/lib/currency';
import { formatMoney, relativeTime } from '@/lib/format';
import { prisma } from '@/lib/prisma';
import { getFamGatewayConfig, getNowPaymentsConfig } from '@/lib/settings';

export const dynamic = 'force-dynamic';
export const metadata: Metadata = { title: 'Wallet' };

export default async function WalletPage() {
  const viewer = await getViewer();
  if (!viewer) redirect('/login?next=/dashboard/wallet');
  const [wallet, transactions, fam, now, ratesResult] = await Promise.all([
    prisma.wallet.upsert({ where: { userId: viewer.id }, create: { userId: viewer.id }, update: {} }),
    prisma.walletTransaction.findMany({ where: { userId: viewer.id }, orderBy: { createdAt: 'desc' }, take: 12 }),
    getFamGatewayConfig(),
    getNowPaymentsConfig(),
    getEffectiveRates(),
  ]);
  const currency = viewer.currency as CurrencyCode;
  const rate = ratesResult.rates[currency] || 1;
  const balanceUsd = Number(wallet.balanceUsd);
  const totalCredits = transactions.filter((tx) => tx.type === 'CREDIT').reduce((sum, tx) => sum + Number(tx.amountUsd), 0);

  return (
    <div>
      <PageHeader title="Wallet" description="A prepaid USD balance for instant checkouts and one-click renewals. Add funds by UPI or crypto; the balance is credited only after the provider confirms payment." />

      <Stagger className="mb-6 grid gap-4 sm:grid-cols-3" gap={70}>
        <div data-stagger className="rounded-2xl border border-brand/30 bg-gradient-to-br from-brand-soft to-card p-6 shadow-soft sm:col-span-1">
          <div className="flex items-center justify-between">
            <span className="flex h-10 w-10 items-center justify-center rounded-xl border border-brand/25 bg-brand/15 text-brand"><Wallet className="h-5 w-5" /></span>
            <span className="text-[10px] font-bold uppercase tracking-wider text-brand">Available</span>
          </div>
          <p className="mt-5 font-display text-[34px] font-extrabold leading-none tracking-[-0.04em] text-ink">{formatMoney(balanceUsd, 'USD')}</p>
          <p className="mt-2 text-xs text-muted">≈ {formatMoney(Math.round(balanceUsd * rate * 100) / 100, currency)} in {currency}</p>
          <p className="mt-4 border-t border-brand/15 pt-3 text-[11px] leading-relaxed text-muted">Wallet funds are held in USD. Display conversion uses the current effective rate and is not a settlement quote.</p>
        </div>
        <div data-stagger className="card-base p-5 sm:p-6"><p className="text-[10px] font-bold uppercase tracking-wider text-muted">Recent top-ups</p><p className="mt-1.5 font-display text-2xl font-extrabold tracking-tight text-ink">{formatMoney(totalCredits, 'USD')}</p><p className="mt-1 text-[11px] text-muted">Across the last {transactions.length} wallet entries</p></div>
        <div data-stagger className="card-base p-5 sm:p-6"><p className="text-[10px] font-bold uppercase tracking-wider text-muted">Spendable in</p><p className="mt-1.5 font-display text-2xl font-extrabold tracking-tight text-ink">{currency}</p><p className="mt-1 text-[11px] text-muted">Your selected display currency · 1 USD = {rate.toFixed(4)} {currency}</p></div>
      </Stagger>

      <div className="grid gap-6 xl:grid-cols-[1fr_0.9fr]">
        <WalletTopupClient currency={currency} rate={rate} famgateway={fam.enabled && fam.configured} nowpayments={now.enabled && now.configured} />

        <div className="card-base overflow-hidden">
          <div className="border-b border-line px-5 py-4 sm:px-6"><h2 className="font-display text-base font-bold text-ink">Recent wallet activity</h2><p className="mt-0.5 text-xs text-muted">Credits, payments, refunds and adjustments.</p></div>
          {transactions.length === 0 ? (
            <p className="px-5 py-10 text-center text-sm text-muted">No wallet activity yet. Once you add funds or pay an invoice with your wallet, movements appear here.</p>
          ) : (
            <div className="divide-y divide-line">
              {transactions.map((tx) => (
                <div key={tx.id} className="flex items-center gap-3 px-5 py-3.5 sm:px-6">
                  <div className="min-w-0 flex-1">
                    <p className="truncate text-xs font-bold text-ink">{tx.description}</p>
                    <p className="mt-0.5 text-[10px] text-muted">{relativeTime(tx.createdAt)}{tx.reference ? ` · ${tx.reference}` : ''}</p>
                  </div>
                  <div className="text-right">
                    <p className={`text-sm font-bold ${tx.type === 'DEBIT' ? 'text-ink' : 'text-brand'}`}>{tx.type === 'DEBIT' ? '−' : '+'}{formatMoney(Number(tx.amountUsd), 'USD')}</p>
                    <p className="mt-0.5 text-[10px] text-muted">after {formatMoney(Number(tx.balanceAfterUsd), 'USD')}</p>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>

      <div className="mt-6 flex items-start gap-2.5 rounded-2xl border border-line bg-card px-4 py-3.5 text-xs leading-relaxed text-muted">
        <Info className="mt-0.5 h-4 w-4 shrink-0 text-brand" />
        Wallet top-ups are non-transferable and can only be spent on RainyCart services. If a paid order cannot be provisioned, our team can refund the wallet balance or the original payment method where the gateway supports it.
      </div>
    </div>
  );
}
