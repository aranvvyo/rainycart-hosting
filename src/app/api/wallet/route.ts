import { NextRequest } from 'next/server';
import { getCurrentUser } from '@/lib/auth';
import { fail, ok, parsePagination } from '@/lib/http';
import { getWalletConfig, getWalletSummary, listWalletTransactions } from '@/lib/wallet';

export const dynamic = 'force-dynamic';

/** Customer wallet summary, balances in minor units, recent activity and config flags. */
export async function GET(request: NextRequest) {
  const user = await getCurrentUser();
  if (!user) return fail('Sign in to view your wallet.', 401);
  const { limit, skip } = parsePagination(request, 25);
  const [summary, history, config] = await Promise.all([
    getWalletSummary(user.id),
    listWalletTransactions(user.id, { take: limit, skip }),
    getWalletConfig(),
  ]);
  return ok({
    ...summary,
    transactions: history.transactions,
    totalTransactions: history.total,
    capabilities: {
      transfersEnabled: config.transfersEnabled,
      withdrawalsEnabled: config.withdrawalsEnabled,
      minWithdrawalUsd: config.minWithdrawalUsd,
      autoRenewEnabled: config.autoRenewEnabled,
      graceDays: config.graceDays,
    },
  });
}
