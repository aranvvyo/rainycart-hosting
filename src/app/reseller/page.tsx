import Link from 'next/link';
import type { Metadata } from 'next';
import { ArrowRight, BadgeCheck, BarChart3, CheckCircle2, Code2, Globe2, ShieldCheck, Wallet } from 'lucide-react';
import { ResellerApplyForm } from '@/components/reseller-client';
import { Badge, ButtonLink, StatusBadge } from '@/components/ui';
import { getViewer } from '@/lib/auth';
import { formatMoney } from '@/lib/format';
import { prisma } from '@/lib/prisma';

export const dynamic = 'force-dynamic';
export const metadata: Metadata = { title: 'Reseller Program', description: 'Resell VPS, RDP and game servers through the RainyCart Reseller API with wholesale pricing and automated provisioning.' };

const BENEFITS = [
  { icon: Wallet, title: 'Wholesale pricing', text: 'Standard reseller discount is 15% off retail, with custom terms for higher volumes. Your wholesale cost is fixed on every API order.' },
  { icon: Code2, title: 'Provisioning API', text: 'Create paid orders, check status and list products with a REST API key. Pterodactyl game servers provision automatically; manual products are queued for our team.' },
  { icon: Globe2, title: 'Your own brand', text: 'You bill your customers directly under your brand. RainyCart stays white-label behind your dashboard or storefront.' },
  { icon: ShieldCheck, title: 'Safe by design', text: 'Master supplier and panel keys never leave our servers. Reseller keys only reach your own orders and services, with per-key rate limits.' },
];

export default async function ResellerPage() {
  const viewer = await getViewer();
  const reseller = viewer ? await prisma.reseller.findUnique({ where: { userId: viewer.id }, include: { apiKeys: { where: { isActive: true }, select: { id: true } } } }) : null;

  return (
    <div className="mx-auto max-w-6xl px-4 py-12 sm:px-6 lg:px-8 lg:py-16">
      <div className="grid items-start gap-10 lg:grid-cols-[1.1fr_0.9fr]">
        <div>
          <div className="eyebrow mb-4"><span className="eyebrow-dot" /> Reseller program</div>
          <h1 className="font-display text-4xl font-extrabold leading-[1.05] tracking-[-0.045em] text-ink sm:text-5xl">Sell hosting under your brand. We run the infrastructure.</h1>
          <p className="mt-5 max-w-xl text-base leading-relaxed text-muted">Add VPS, Windows RDP desktops and Pterodactyl game servers to your product line without operating servers or panels. Approved resellers get wholesale pricing, a reseller wallet and an API that creates and provisions orders automatically.</p>
          <div className="mt-7 flex flex-wrap gap-3">
            <ButtonLink href="/reseller/docs" size="lg" variant="secondary"><Code2 className="h-4 w-4" /> Read the API docs</ButtonLink>
            {reseller?.status === 'ACTIVE' && <ButtonLink href="/reseller/dashboard" size="lg">Open reseller dashboard <ArrowRight className="h-4 w-4" /></ButtonLink>}
          </div>

          <div className="mt-10 grid gap-4 sm:grid-cols-2">
            {BENEFITS.map((benefit) => (
              <div key={benefit.title} className="rounded-2xl border border-line bg-card p-5 shadow-soft">
                <span className="flex h-10 w-10 items-center justify-center rounded-xl border border-brand/20 bg-brand-soft text-brand"><benefit.icon className="h-5 w-5" /></span>
                <h2 className="mt-3.5 font-display text-base font-bold text-ink">{benefit.title}</h2>
                <p className="mt-1.5 text-xs leading-relaxed text-muted">{benefit.text}</p>
              </div>
            ))}
          </div>

          <div className="mt-8">
            <h2 className="font-display text-lg font-bold tracking-tight text-ink">How it works</h2>
            <ol className="mt-4 grid gap-3 sm:grid-cols-2">
              {[
                ['Apply and get approved', 'Create an account, verify your email and submit your company details. Our team reviews applications quickly.'],
                ['Add reseller wallet funds', 'An administrator credits your reseller wallet after a bank transfer or agreed payment method. Every API order is paid from this USD balance.'],
                ['Create an API key', 'Generate a key in your reseller dashboard. Keys are hashed at rest and can be revoked at any time.'],
                ['Order through the API', 'Call POST /api/v1/reseller/orders with a product and configuration. Paid orders are created and Pterodactyl servers provision automatically.'],
              ].map(([title, text], index) => (
                <li key={title} className="rounded-2xl border border-line bg-card p-4 shadow-soft">
                  <span className="font-mono text-[11px] font-bold text-brand">0{index + 1}</span>
                  <p className="mt-1 text-sm font-bold text-ink">{title}</p>
                  <p className="mt-1 text-xs leading-relaxed text-muted">{text}</p>
                </li>
              ))}
            </ol>
          </div>
        </div>

        <div className="lg:sticky lg:top-24">
          {reseller ? (
            <div className="rounded-2xl border border-line bg-card p-5 shadow-soft sm:p-6">
              <div className="flex items-center justify-between gap-2"><h2 className="font-display text-base font-bold text-ink">Your reseller account</h2><StatusBadge status={reseller.status} /></div>
              <p className="mt-2 text-sm text-muted">{reseller.companyName || 'Reseller application'} · applied {reseller.createdAt.toLocaleDateString('en-GB')}</p>
              <dl className="mt-4 space-y-2.5 text-xs">
                <div className="flex justify-between gap-3"><dt className="text-muted">Wholesale discount</dt><dd className="font-bold text-ink">{Number(reseller.wholesaleDiscountPercent)}%</dd></div>
                <div className="flex justify-between gap-3"><dt className="text-muted">Reseller wallet</dt><dd className="font-bold text-ink">{formatMoney(Number(reseller.walletBalanceUsd), 'USD')}</dd></div>
                <div className="flex justify-between gap-3"><dt className="text-muted">Active API keys</dt><dd className="font-bold text-ink">{reseller.apiKeys.length}</dd></div>
                <div className="flex justify-between gap-3"><dt className="text-muted">Monthly order limit</dt><dd className="font-bold text-ink">{reseller.monthlyOrderLimit}</dd></div>
              </dl>
              {reseller.status === 'ACTIVE' ? (
                <ButtonLink href="/reseller/dashboard" size="lg" className="mt-5 w-full">Open reseller dashboard <ArrowRight className="h-4 w-4" /></ButtonLink>
              ) : reseller.status === 'PENDING' ? (
                <div className="mt-5 flex items-start gap-2.5 rounded-xl border border-warning/30 bg-warning/10 px-3.5 py-3 text-xs leading-relaxed text-warning"><BadgeCheck className="mt-0.5 h-4 w-4 shrink-0" /> Your application is being reviewed. You will receive a notification when it is approved. API keys and ordering unlock after approval.</div>
              ) : (
                <div className="mt-5 rounded-xl border border-danger/30 bg-danger/10 px-3.5 py-3 text-xs leading-relaxed text-danger">Your reseller account is {reseller.status.toLowerCase()}. Contact support for details.</div>
              )}
            </div>
          ) : (
            <ResellerApplyForm signedIn={Boolean(viewer)} emailVerified={Boolean(viewer?.emailVerifiedAt)} />
          )}

          <div className="mt-4 rounded-2xl border border-line bg-card p-5 text-xs leading-relaxed text-muted shadow-soft">
            <h3 className="flex items-center gap-2 font-display text-sm font-bold text-ink"><BadgeCheck className="h-4 w-4 text-brand" /> Good to know</h3>
            <ul className="mt-3 space-y-2">
              {['Orders are created in USD and paid instantly from your reseller wallet balance.', 'Pterodactyl game servers provision automatically after the order is paid; manual VPS/RDP products are completed by our team.', 'Idempotency keys protect against accidental duplicate orders and charges.', 'Reselling is subject to fair use and our acceptable use policy.'].map((item) => <li key={item} className="flex items-start gap-2"><CheckCircle2 className="mt-0.5 h-3.5 w-3.5 shrink-0 text-brand" /> {item}</li>)}
            </ul>
          </div>
        </div>
      </div>
    </div>
  );
}
