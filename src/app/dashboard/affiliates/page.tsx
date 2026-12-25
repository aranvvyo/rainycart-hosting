import { redirect } from 'next/navigation';
import type { Metadata } from 'next';
import { BadgeCheck, Clock, Gift, Link2, Users, Wallet } from 'lucide-react';
import { AffiliateApplyButton } from '@/components/affiliate-apply-button';
import { CopyField } from '@/components/service-actions';
import { Badge, EmptyState, PageHeader, StatusBadge } from '@/components/ui';
import { getViewer } from '@/lib/auth';
import { formatDate, formatMoney, relativeTime } from '@/lib/format';
import { prisma } from '@/lib/prisma';
import { getFamGatewayConfig } from '@/lib/settings';

export const dynamic = 'force-dynamic';
export const metadata: Metadata = { title: 'Affiliates' };

export default async function AffiliatesPage() {
  const viewer = await getViewer();
  if (!viewer) redirect('/login?next=/dashboard/affiliates');
  const affiliate = await prisma.affiliate.findUnique({
    where: { userId: viewer.id },
    include: { referrals: { orderBy: { createdAt: 'desc' }, include: { referredUser: { select: { name: true, createdAt: true } } } }, commissions: { orderBy: { createdAt: 'desc' }, take: 30, include: { order: { select: { orderNumber: true } } } } },
  });
  const fam = await getFamGatewayConfig();
  const siteUrl = (process.env.APP_URL || 'http://localhost:3000').replace(/\/+$/, '');
  const referralLink = affiliate ? `${siteUrl}/?ref=${affiliate.referralCode}` : '';

  return (
    <div>
      <PageHeader title="Affiliates" description="Earn recurring commission when people you refer buy hosting. Approved affiliates get a referral link and a USD commission balance credited when referred orders are paid." />

      {!affiliate ? (
        <div className="card-base">
          <EmptyState
            icon={Gift}
            title="Earn by sharing RainyCart"
            description="Apply in one click. When approved, you receive a referral code, a 10% commission on paid orders from referred customers, and a dashboard that tracks clicks, signups and commissions."
            action={<AffiliateApplyButton />}
          />
          <div className="grid gap-4 border-t border-line p-6 sm:grid-cols-3">
            {[{ icon: Link2, title: 'Share your link', text: 'Send your unique referral link to friends, communities or clients.' }, { icon: Users, title: 'They sign up', text: 'New customers who register through your link are attributed to your account.' }, { icon: Wallet, title: 'You earn commission', text: 'Commission is credited to your affiliate balance when their order is paid.' }].map((step) => (
              <div key={step.title} className="rounded-xl border border-line bg-elevated/40 p-4"><step.icon className="h-4 w-4 text-brand" /><p className="mt-2 text-sm font-bold text-ink">{step.title}</p><p className="mt-1 text-xs leading-relaxed text-muted">{step.text}</p></div>
            ))}
          </div>
        </div>
      ) : affiliate.status !== 'ACTIVE' ? (
        <div className="card-base p-6 sm:p-8">
          <div className="flex items-start gap-3">
            <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl border border-warning/30 bg-warning/10 text-warning"><Clock className="h-5 w-5" /></span>
            <div>
              <div className="flex flex-wrap items-center gap-2"><h2 className="font-display text-lg font-bold text-ink">Application {affiliate.status.toLowerCase()}</h2><StatusBadge status={affiliate.status} /></div>
              <p className="mt-2 max-w-xl text-sm leading-relaxed text-muted">Your reserved referral code is <strong className="font-mono text-ink">{affiliate.referralCode}</strong>. Our team reviews affiliate applications before activation so commission payouts stay accurate. You will receive a notification when your status changes.</p>
              <p className="mt-2 text-xs text-muted">Applied {formatDate(affiliate.createdAt)}. Proposed commission: {Number(affiliate.commissionPercent)}%.</p>
            </div>
          </div>
        </div>
      ) : (
        <div className="space-y-6">
          <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
            <div className="card-base p-5"><span className="flex h-9 w-9 items-center justify-center rounded-xl border border-brand/25 bg-brand-soft text-brand"><Wallet className="h-4 w-4" /></span><p className="mt-3 text-[10px] font-bold uppercase tracking-wider text-muted">Commission balance</p><p className="mt-0.5 font-display text-2xl font-extrabold tracking-tight text-ink">{formatMoney(Number(affiliate.balanceUsd), 'USD')}</p></div>
            <div className="card-base p-5"><span className="flex h-9 w-9 items-center justify-center rounded-xl border border-line bg-elevated text-brand"><BadgeCheck className="h-4 w-4" /></span><p className="mt-3 text-[10px] font-bold uppercase tracking-wider text-muted">Commission rate</p><p className="mt-0.5 font-display text-2xl font-extrabold tracking-tight text-ink">{Number(affiliate.commissionPercent)}%</p></div>
            <div className="card-base p-5"><span className="flex h-9 w-9 items-center justify-center rounded-xl border border-line bg-elevated text-brand"><Users className="h-4 w-4" /></span><p className="mt-3 text-[10px] font-bold uppercase tracking-wider text-muted">Referred signups</p><p className="mt-0.5 font-display text-2xl font-extrabold tracking-tight text-ink">{affiliate.referrals.length}</p></div>
            <div className="card-base p-5"><span className="flex h-9 w-9 items-center justify-center rounded-xl border border-line bg-elevated text-brand"><Gift className="h-4 w-4" /></span><p className="mt-3 text-[10px] font-bold uppercase tracking-wider text-muted">Commissions earned</p><p className="mt-0.5 font-display text-2xl font-extrabold tracking-tight text-ink">{affiliate.commissions.length}</p></div>
          </div>

          <div className="card-base p-5 sm:p-6">
            <h2 className="flex items-center gap-2 font-display text-base font-bold text-ink"><Link2 className="h-4 w-4 text-brand" /> Your referral link</h2>
            <div className="mt-3 flex flex-wrap items-center gap-2">
              <code className="min-w-0 flex-1 break-all rounded-xl border border-line bg-elevated/50 px-3.5 py-2.5 text-xs text-ink">{referralLink}</code>
              <CopyField value={referralLink} label="referral link" />
              <CopyField value={affiliate.referralCode} label="referral code" />
            </div>
            <p className="mt-2 text-[11px] text-muted">Referral code: <span className="font-mono font-bold text-ink">{affiliate.referralCode}</span>. Commission is credited when a referred customer&apos;s first order is paid; self-referrals and duplicate accounts do not qualify.</p>
          </div>

          <div className="grid gap-6 xl:grid-cols-2">
            <section className="card-base overflow-hidden">
              <div className="border-b border-line px-5 py-4 sm:px-6"><h2 className="font-display text-base font-bold text-ink">Referred customers</h2><p className="mt-0.5 text-xs text-muted">People who registered with your link or code.</p></div>
              {affiliate.referrals.length === 0 ? <EmptyState compact icon={Users} title="No referrals yet" description="Share your link to start earning. New signups are tracked automatically through the ref parameter and cookie." /> : (
                <div className="divide-y divide-line">{affiliate.referrals.map((referral) => (
                  <div key={referral.id} className="flex items-center gap-3 px-5 py-3.5 sm:px-6"><span className="flex h-8 w-8 items-center justify-center rounded-lg bg-elevated text-xs font-bold text-brand">{referral.referredUser.name.charAt(0).toUpperCase()}</span><div className="min-w-0 flex-1"><p className="truncate text-xs font-bold text-ink">{referral.referredUser.name}</p><p className="mt-0.5 text-[10px] text-muted">Joined {formatDate(referral.referredUser.createdAt)}</p></div><Badge variant="outline">Referred</Badge></div>
                ))}</div>
              )}
            </section>
            <section className="card-base overflow-hidden">
              <div className="border-b border-line px-5 py-4 sm:px-6"><h2 className="font-display text-base font-bold text-ink">Commission history</h2><p className="mt-0.5 text-xs text-muted">Credited when a referred order is verified and paid.</p></div>
              {affiliate.commissions.length === 0 ? <EmptyState compact icon={Gift} title="No commissions yet" description="Commission entries appear when a referred customer completes a paid order. Payouts are processed by our billing team on request." /> : (
                <div className="divide-y divide-line">{affiliate.commissions.map((commission) => (
                  <div key={commission.id} className="flex items-center gap-3 px-5 py-3.5 sm:px-6"><span className="flex h-8 w-8 items-center justify-center rounded-lg bg-brand-soft text-brand"><Gift className="h-3.5 w-3.5" /></span><div className="min-w-0 flex-1"><p className="truncate font-mono text-xs font-bold text-ink">{commission.order.orderNumber}</p><p className="mt-0.5 text-[10px] text-muted">{relativeTime(commission.createdAt)}</p></div><div className="text-right"><p className="text-sm font-bold text-brand">+{formatMoney(Number(commission.amountUsd), 'USD')}</p><p className="text-[10px] text-muted">{commission.status}</p></div></div>
                ))}</div>
              )}
            </section>
          </div>
        </div>
      )}
      {fam.enabled && <p className="mt-5 text-[11px] text-muted">Affiliate balance is tracked in USD. Payout methods are arranged manually by the billing team; no automatic payout is triggered from this page.</p>}
    </div>
  );
}
