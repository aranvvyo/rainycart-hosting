import type { Metadata } from 'next';
import { WithdrawalsAdmin } from '@/components/admin/admin-withdrawals';
import { PageHeader } from '@/components/ui';
import { canViewSection, requireAdminPage } from '@/lib/admin';

export const dynamic = 'force-dynamic';
export const metadata: Metadata = { title: 'Admin Deposits & Withdrawals' };

export default async function AdminWithdrawalsPage() {
  const viewer = await requireAdminPage();
  return (
    <div>
      <PageHeader title="Deposits & Withdrawals" description="Review withdrawal requests, inspect encrypted payout details, approve payouts, mark them paid or reject and refund the held funds. Wallet top-ups and deposits are verified in Transactions." />
      {canViewSection(viewer, 'withdrawals') ? <WithdrawalsAdmin /> : <div className="card-base p-6 text-sm text-muted">Your role does not include wallets.manage.</div>}
    </div>
  );
}
