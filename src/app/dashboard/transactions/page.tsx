import { redirect } from 'next/navigation';
import type { Metadata } from 'next';
import { ArrowDownLeft, ArrowUpRight, ReceiptText, Wallet } from 'lucide-react';
import { PageHeader, StatusBadge } from '@/components/ui';
import { getViewer } from '@/lib/auth';
import { PAYMENT_STATUS_LABELS, type CurrencyCode } from '@/lib/constants';
import { formatDateTime, formatMoney, relativeTime, titleCase } from '@/lib/format';
import { prisma } from '@/lib/prisma';
import { parsePageParams } from '@/lib/pagination';
import { Pagination } from '@/components/pagination';

export const dynamic = 'force-dynamic';
export const metadata: Metadata = { title: 'Transactions' };

const WALLET_TX_LABELS: Record<string, string> = {
  CREDIT: 'Wallet top-up', DEBIT: 'Wallet payment', REFUND: 'Refund', ADJUSTMENT: 'Adjustment', COMMISSION: 'Affiliate commission', RESELLER_DEPOSIT: 'Partner deposit',
};

export default async function TransactionsPage({ searchParams }: { searchParams: Promise<{ page?: string }> }) {
  const viewer = await getViewer();
  if (!viewer) redirect('/login?next=/dashboard/transactions');
  const { page: pageParam } = await searchParams;
  const { page, limit, skip, totalPages } = parsePageParams({ page: pageParam }, { defaultLimit: 25 });
  const [payments, paymentCount, walletTx, wallet, walletTxCount] = await Promise.all([
    prisma.payment.findMany({ where: { userId: viewer.id }, orderBy: { createdAt: 'desc' }, skip, take: limit, include: { order: { select: { orderNumber: true } } } }),
    prisma.payment.count({ where: { userId: viewer.id } }),
    prisma.walletTransaction.findMany({ where: { userId: viewer.id }, orderBy: { createdAt: 'desc' }, skip, take: limit }),
    prisma.wallet.findUnique({ where: { userId: viewer.id } }),
    prisma.walletTransaction.count({ where: { userId: viewer.id } }),
  ]);

  return (
    <div>
      <PageHeader title="Transactions" description="Every gateway payment, settlement conversion and wallet movement on your account. Provider references are stored for support and reconciliation." />

      <div className="mb-6 grid gap-4 sm:grid-cols-3">
        <div className="card-base p-5"><p className="text-[10px] font-bold uppercase tracking-wider text-muted">Wallet balance</p><p className="mt-1 font-display text-2xl font-extrabold tracking-tight text-ink">{formatMoney(Number(wallet?.balanceUsd ?? 0), 'USD')}</p><p className="mt-1 text-[11px] text-muted">Stored and settled in USD</p></div>
        <div className="card-base p-5"><p className="text-[10px] font-bold uppercase tracking-wider text-muted">Payment records</p><p className="mt-1 font-display text-2xl font-extrabold tracking-tight text-ink">{payments.length}</p><p className="mt-1 text-[11px] text-muted">{paymentCount} total · 25 per page</p></div>
        <div className="card-base p-5"><p className="text-[10px] font-bold uppercase tracking-wider text-muted">Wallet movements</p><p className="mt-1 font-display text-2xl font-extrabold tracking-tight text-ink">{walletTx.length}</p><p className="mt-1 text-[11px] text-muted">Credits, debits and adjustments</p></div>
      </div>

      <div className="grid gap-6 xl:grid-cols-2">
        <section className="card-base overflow-hidden">
          <div className="border-b border-line px-5 py-4 sm:px-6"><h2 className="flex items-center gap-2 font-display text-base font-bold text-ink"><ReceiptText className="h-4 w-4 text-brand" /> Payment transactions</h2><p className="mt-0.5 text-xs text-muted">Displayed in the currency you paid, with the amount the gateway actually settled.</p></div>
          {payments.length === 0 ? (
            <p className="px-5 py-10 text-center text-sm text-muted">No payment attempts yet. They appear here as soon as you start a checkout.</p>
          ) : (
            <div className="divide-y divide-line">
              {payments.map((payment) => (
                <div key={payment.id} className="flex flex-wrap items-start gap-x-3 gap-y-2 px-5 py-3.5 sm:px-6">
                  <span className="mt-0.5 flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-brand-soft text-brand">{payment.gateway === 'wallet' ? <Wallet className="h-3.5 w-3.5" /> : <ArrowUpRight className="h-3.5 w-3.5" />}</span>
                  <div className="min-w-0 flex-1">
                    <p className="text-xs font-bold text-ink">{payment.gateway === 'famgateway' ? 'UPI via FamGateway' : payment.gateway === 'nowpayments' ? 'Crypto via NOWPayments' : 'Wallet payment'}</p>
                    <p className="mt-0.5 font-mono text-[10px] text-muted">{payment.order.orderNumber} · {formatDateTime(payment.createdAt)}</p>
                    <p className="mt-1 break-all font-mono text-[10px] text-muted">ref: {payment.providerPaymentId || payment.providerOrderId || payment.idempotencyKey}</p>
                  </div>
                  <div className="text-right">
                    <p className="text-sm font-bold text-ink">{formatMoney(Number(payment.amount), payment.currency as CurrencyCode)}</p>
                    <p className="mt-0.5 text-[10px] text-muted">settled {formatMoney(Number(payment.settlementAmount), payment.settlementCurrency as CurrencyCode)} @ {Number(payment.settlementExchangeRate).toFixed(4)}</p>
                    <div className="mt-1.5 flex justify-end"><StatusBadge status={payment.status} label={PAYMENT_STATUS_LABELS[payment.status] ?? titleCase(payment.status)} /></div>
                  </div>
                </div>
              ))}
            </div>
          )}
        </section>

        <section className="card-base overflow-hidden">
          <div className="border-b border-line px-5 py-4 sm:px-6"><h2 className="flex items-center gap-2 font-display text-base font-bold text-ink"><Wallet className="h-4 w-4 text-brand" /> Wallet ledger</h2><p className="mt-0.5 text-xs text-muted">Wallet balances are always in USD. Every credit and debit is recorded with the balance after the movement.</p></div>
          {walletTx.length === 0 ? (
            <p className="px-5 py-10 text-center text-sm text-muted">No wallet movements yet. Top up your wallet to pay for orders and renewals instantly.</p>
          ) : (
            <div className="divide-y divide-line">
              {walletTx.map((tx) => (
                <div key={tx.id} className="flex items-start gap-3 px-5 py-3.5 sm:px-6">
                  <span className={`mt-0.5 flex h-8 w-8 shrink-0 items-center justify-center rounded-lg ${['CREDIT', 'REFUND', 'COMMISSION', 'RESELLER_DEPOSIT'].includes(tx.type) ? 'bg-brand-soft text-brand' : 'bg-warning/10 text-warning'}`}>
                    {['CREDIT', 'REFUND', 'COMMISSION', 'RESELLER_DEPOSIT'].includes(tx.type) ? <ArrowDownLeft className="h-3.5 w-3.5" /> : <ArrowUpRight className="h-3.5 w-3.5" />}
                  </span>
                  <div className="min-w-0 flex-1">
                    <p className="text-xs font-bold text-ink">{WALLET_TX_LABELS[tx.type] ?? titleCase(tx.type)}</p>
                    <p className="mt-0.5 truncate text-[11px] text-muted">{tx.description}</p>
                    <p className="mt-0.5 text-[10px] text-muted">{relativeTime(tx.createdAt)}{tx.reference ? ` · ${tx.reference}` : ''}</p>
                  </div>
                  <div className="text-right">
                    <p className={`text-sm font-bold ${['CREDIT', 'REFUND', 'COMMISSION', 'RESELLER_DEPOSIT'].includes(tx.type) ? 'text-brand' : 'text-ink'}`}>{['CREDIT', 'REFUND', 'COMMISSION', 'RESELLER_DEPOSIT'].includes(tx.type) ? '+' : '−'}{formatMoney(Number(tx.amountUsd), 'USD')}</p>
                    <p className="mt-0.5 text-[10px] text-muted">balance {formatMoney(Number(tx.balanceAfterUsd), 'USD')}</p>
                  </div>
                </div>
              ))}
            </div>
          )}
        </section>
      </div>
      <Pagination page={page} pages={Math.max(totalPages(paymentCount), totalPages(walletTxCount))} basePath="/dashboard/transactions" />
    </div>
  );
}
