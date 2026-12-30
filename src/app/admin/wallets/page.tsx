import Link from 'next/link';
import type { Metadata } from 'next';
import { Wallet } from 'lucide-react';
import { EmptyState, PageHeader } from '@/components/ui';
import { canViewSection, requireAdminPage } from '@/lib/admin';
import { formatDateTime, formatMoney, relativeTime, titleCase } from '@/lib/format';
import { prisma } from '@/lib/prisma';
import { parsePageParams } from '@/lib/pagination';
import { Pagination } from '@/components/pagination';

export const dynamic = 'force-dynamic';
export const metadata: Metadata = { title: 'Admin Wallets' };
export default async function AdminWalletsPage({ searchParams }: { searchParams: Promise<{ page?: string }> }) {
  const viewer = await requireAdminPage();
  if (!canViewSection(viewer, 'wallets')) return <div className="card-base"><EmptyState icon={Wallet} title="No access" description="Your role does not include wallets.manage." /></div>;
  const { page: pageParam } = await searchParams;
  const { page, limit, skip, totalPages } = parsePageParams({ page: pageParam }, { defaultLimit: 25 });
  const [wallets, walletCount, total, recentTx, resellerTotal] = await Promise.all([
    prisma.wallet.findMany({ orderBy: { balanceUsd: 'desc' }, skip, take: limit, include: { user: { select: { id: true, name: true, email: true, status: true } } } }),
    prisma.wallet.count(),
    prisma.wallet.aggregate({ _sum: { balanceUsd: true } }),
    prisma.walletTransaction.findMany({ orderBy: { createdAt: 'desc' }, take: limit, include: { user: { select: { id: true, name: true, email: true } }, createdBy: { select: { name: true } } } }),
    prisma.reseller.aggregate({ _sum: { walletBalanceUsd: true } }),
  ]);
  return (
    <div>
      <PageHeader title="Wallets" description="Customer wallets are prepaid USD balances. Open a customer profile to credit or debit a wallet with an audited adjustment. Reseller wallets are managed under Resellers." />
      <div className="mb-6 grid gap-4 sm:grid-cols-3">
        <div className="card-base p-5"><p className="text-[10px] font-bold uppercase tracking-wider text-muted">Total customer wallet liability</p><p className="mt-1 font-display text-2xl font-extrabold tracking-tight text-ink">{formatMoney(Number(total._sum.balanceUsd ?? 0), 'USD')}</p></div>
        <div className="card-base p-5"><p className="text-[10px] font-bold uppercase tracking-wider text-muted">Reseller wallet liability</p><p className="mt-1 font-display text-2xl font-extrabold tracking-tight text-ink">{formatMoney(Number(resellerTotal._sum.walletBalanceUsd ?? 0), 'USD')}</p></div>
        <div className="card-base p-5"><p className="text-[10px] font-bold uppercase tracking-wider text-muted">Wallets with balances</p><p className="mt-1 font-display text-2xl font-extrabold tracking-tight text-ink">{wallets.filter((wallet) => Number(wallet.balanceUsd) > 0).length}</p></div>
      </div>
      <div className="grid gap-6 xl:grid-cols-[0.9fr_1.1fr]">
        <section className="card-base overflow-hidden">
          <div className="border-b border-line px-5 py-4"><h2 className="font-display text-base font-bold text-ink">Customer wallets</h2><p className="mt-0.5 text-xs text-muted">Top wallets by balance.</p></div>
          {wallets.length === 0 ? <p className="px-5 py-8 text-center text-sm text-muted">No wallets exist yet. A wallet is created when a customer first adds funds or pays with wallet.</p> : (
            <div className="divide-y divide-line">
              {wallets.map((wallet) => (
                <Link key={wallet.id} href={`/admin/customers/${wallet.user.id}`} className="flex items-center gap-3 px-5 py-3.5 transition hover:bg-elevated/30">
                  <span className="flex h-8 w-8 items-center justify-center rounded-lg bg-elevated text-xs font-bold text-brand">{wallet.user.name.charAt(0).toUpperCase()}</span>
                  <div className="min-w-0 flex-1"><p className="truncate text-xs font-bold text-ink">{wallet.user.name}</p><p className="truncate text-[10px] text-muted">{wallet.user.email} · {wallet.user.status}</p></div>
                  <div className="text-right"><p className="text-sm font-bold text-ink">{formatMoney(Number(wallet.balanceUsd), 'USD')}</p><p className="mt-0.5 text-[10px] text-muted">updated {relativeTime(wallet.updatedAt)}</p></div>
                </Link>
              ))}
            </div>
          )}
        </section>
        <section className="card-base overflow-hidden">
          <div className="border-b border-line px-5 py-4"><h2 className="font-display text-base font-bold text-ink">Recent wallet ledger entries</h2><p className="mt-0.5 text-xs text-muted">Top-ups, payments, refunds, adjustments and affiliate commissions.</p></div>
          {recentTx.length === 0 ? <p className="px-5 py-8 text-center text-sm text-muted">No wallet movements recorded yet.</p> : (
            <div className="max-h-[620px] divide-y divide-line overflow-y-auto">
              {recentTx.map((tx) => (
                <div key={tx.id} className="flex items-start gap-3 px-5 py-3.5">
                  <div className="min-w-0 flex-1"><p className="text-xs font-bold text-ink">{titleCase(tx.type)} · {tx.user.name}</p><p className="mt-0.5 text-[11px] text-muted">{tx.description}</p><p className="mt-0.5 text-[10px] text-muted">{formatDateTime(tx.createdAt)}{tx.reference ? ` · ${tx.reference}` : ''}{tx.createdBy ? ` · by ${tx.createdBy.name}` : ''}</p></div>
                  <div className="text-right"><p className={`text-sm font-bold ${tx.type === 'DEBIT' ? 'text-ink' : 'text-brand'}`}>{tx.type === 'DEBIT' ? '−' : '+'}{formatMoney(Number(tx.amountUsd), 'USD')}</p><p className="mt-0.5 text-[10px] text-muted">after {formatMoney(Number(tx.balanceAfterUsd), 'USD')}</p></div>
                </div>
              ))}
            </div>
          )}
        </section>
      </div>
      <Pagination page={page} pages={totalPages(walletCount)} basePath="/admin/wallets" />
    </div>
  );
}
