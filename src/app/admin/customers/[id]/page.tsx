import Link from 'next/link';
import { notFound } from 'next/navigation';
import type { Metadata } from 'next';
import { ArrowLeft, FileText, LifeBuoy, ReceiptText, Server, Users } from 'lucide-react';
import { AdminCustomerPanel, AdminFavoriteButton } from '@/components/admin/admin-actions';
import { Badge, EmptyState, PageHeader, StatusBadge } from '@/components/ui';
import { canViewSection, requireAdminPage } from '@/lib/admin';
import { ORDER_STATUS_LABELS, type CurrencyCode } from '@/lib/constants';
import { formatDate, formatDateTime, formatMoney, relativeTime, titleCase } from '@/lib/format';
import { prisma } from '@/lib/prisma';

export const dynamic = 'force-dynamic';
export const metadata: Metadata = { title: 'Customer Profile' };

export default async function AdminCustomerDetailPage({ params }: { params: Promise<{ id: string }> }) {
  const viewer = await requireAdminPage();
  if (!canViewSection(viewer, 'customers')) notFound();
  const { id } = await params;
  const user = await prisma.user.findUnique({
    where: { id },
    include: {
      role: true,
      wallet: true,
      reseller: true,
      affiliate: { include: { _count: { select: { referrals: true, commissions: true } } } },
      orders: { orderBy: { createdAt: 'desc' }, take: 8 },
      services: { orderBy: { createdAt: 'desc' }, take: 8, include: { pterodactylMapping: true } },
      invoices: { orderBy: { issuedAt: 'desc' }, take: 8 },
      tickets: { orderBy: { updatedAt: 'desc' }, take: 6 },
      _count: { select: { orders: true, services: true, invoices: true, sessions: true } },
    },
  });
  if (!user) notFound();
  const favorite = await prisma.adminFavorite.findUnique({ where: { adminId_customerId: { adminId: viewer.id, customerId: user.id } } });

  return (
    <div>
      <Link href="/admin/customers" className="mb-4 inline-flex items-center gap-1.5 text-sm font-semibold text-muted transition hover:text-ink"><ArrowLeft className="h-4 w-4" /> All customers</Link>
      <PageHeader eyebrow="Customer profile" title={user.name} description={`${user.email} · joined ${formatDate(user.createdAt)} · ${user._count.sessions} active session${user._count.sessions === 1 ? '' : 's'}`}>
        <div className="mt-3 flex flex-wrap items-center gap-2">
          <Badge variant={user.role.isStaff ? 'success' : 'outline'}>{user.role.name}</Badge>
          <Badge variant={user.status === 'ACTIVE' ? 'success' : 'danger'}>{user.status}</Badge>
          {user.emailVerifiedAt ? <Badge variant="outline">Email verified</Badge> : <Badge variant="warning">Email not verified</Badge>}
          <Badge variant={user.twoFactorEnabled ? 'success' : 'outline'}>2FA {user.twoFactorEnabled ? 'on' : 'off'}</Badge>
          {user.reseller && <Badge variant={user.reseller.status === 'ACTIVE' ? 'success' : 'warning'}>Reseller · {user.reseller.status}</Badge>}
          {user.affiliate && <Badge variant={user.affiliate.status === 'ACTIVE' ? 'success' : 'warning'}>Affiliate · {user.affiliate.status}</Badge>}
          <AdminFavoriteButton customerId={user.id} initialFavorite={Boolean(favorite)} />
        </div>
      </PageHeader>

      <div className="mb-6 grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <div className="card-base p-4"><p className="text-[10px] font-bold uppercase tracking-wider text-muted">Wallet balance</p><p className="mt-1 font-display text-2xl font-extrabold tracking-tight text-ink">{formatMoney(Number(user.wallet?.balanceUsd ?? 0), 'USD')}</p></div>
        <div className="card-base p-4"><p className="text-[10px] font-bold uppercase tracking-wider text-muted">Orders</p><p className="mt-1 font-display text-2xl font-extrabold tracking-tight text-ink">{user._count.orders}</p></div>
        <div className="card-base p-4"><p className="text-[10px] font-bold uppercase tracking-wider text-muted">Services</p><p className="mt-1 font-display text-2xl font-extrabold tracking-tight text-ink">{user._count.services}</p></div>
        <div className="card-base p-4"><p className="text-[10px] font-bold uppercase tracking-wider text-muted">Invoices</p><p className="mt-1 font-display text-2xl font-extrabold tracking-tight text-ink">{user._count.invoices}</p></div>
      </div>

      <div className="grid gap-6 xl:grid-cols-[1.2fr_0.8fr]">
        <div className="space-y-6">
          <section className="card-base overflow-hidden">
            <div className="flex items-center justify-between border-b border-line px-5 py-4"><h2 className="flex items-center gap-2 font-display text-base font-bold text-ink"><ReceiptText className="h-4 w-4 text-brand" /> Recent orders</h2><Link href={`/admin/orders?q=${encodeURIComponent(user.email)}`} className="text-xs font-bold text-brand hover:underline">All orders</Link></div>
            {user.orders.length === 0 ? <p className="px-5 py-6 text-xs text-muted">This customer has not placed an order yet.</p> : (
              <div className="divide-y divide-line">{user.orders.map((order) => (
                <Link key={order.id} href={`/admin/orders/${order.id}`} className="flex items-center gap-3 px-5 py-3.5 transition hover:bg-elevated/30">
                  <div className="min-w-0 flex-1"><p className="font-mono text-xs font-bold text-ink">{order.orderNumber}</p><p className="mt-0.5 text-[10px] text-muted">{relativeTime(order.createdAt)} · base {formatMoney(Number(order.baseTotalUsd), 'USD')}</p></div>
                  <StatusBadge status={order.status} label={ORDER_STATUS_LABELS[order.status] ?? titleCase(order.status)} />
                  <span className="w-20 text-right text-xs font-bold text-ink">{formatMoney(Number(order.total), order.currency as CurrencyCode)}</span>
                </Link>
              ))}</div>
            )}
          </section>

          <section className="card-base overflow-hidden">
            <div className="border-b border-line px-5 py-4"><h2 className="flex items-center gap-2 font-display text-base font-bold text-ink"><Server className="h-4 w-4 text-brand" /> Services</h2></div>
            {user.services.length === 0 ? <p className="px-5 py-6 text-xs text-muted">No services on this account yet.</p> : (
              <div className="divide-y divide-line">{user.services.map((service) => (
                <div key={service.id} className="flex flex-wrap items-center gap-3 px-5 py-3.5">
                  <div className="min-w-0 flex-1"><p className="text-xs font-bold text-ink">{service.name}</p><p className="mt-0.5 text-[10px] text-muted">{service.type.replace('_', ' ')} · {service.location ?? 'Location pending'}{service.nextDueAt ? ` · renews ${formatDate(service.nextDueAt)}` : ''}{service.pterodactylMapping ? ' · Pterodactyl' : ''}</p></div>
                  <StatusBadge status={service.status} />
                  {service.orderId && <Link href={`/admin/orders/${service.orderId}`} className="text-xs font-bold text-brand hover:underline">Order</Link>}
                </div>
              ))}</div>
            )}
          </section>

          <section className="card-base overflow-hidden">
            <div className="border-b border-line px-5 py-4"><h2 className="flex items-center gap-2 font-display text-base font-bold text-ink"><FileText className="h-4 w-4 text-brand" /> Invoices</h2></div>
            {user.invoices.length === 0 ? <p className="px-5 py-6 text-xs text-muted">No invoices yet.</p> : (
              <div className="divide-y divide-line">{user.invoices.map((invoice) => (
                <Link key={invoice.id} href={`/dashboard/invoices/${invoice.id}`} className="flex items-center gap-3 px-5 py-3.5 transition hover:bg-elevated/30">
                  <div className="min-w-0 flex-1"><p className="font-mono text-xs font-bold text-ink">{invoice.invoiceNumber}</p><p className="mt-0.5 text-[10px] text-muted">Issued {formatDate(invoice.issuedAt)} · due {formatDate(invoice.dueAt)}</p></div>
                  <StatusBadge status={invoice.status} label={titleCase(invoice.status)} />
                  <span className="w-24 text-right text-xs font-bold text-ink">{formatMoney(Number(invoice.total), invoice.currency as CurrencyCode)}</span>
                </Link>
              ))}</div>
            )}
          </section>

          <section className="card-base overflow-hidden">
            <div className="border-b border-line px-5 py-4"><h2 className="flex items-center gap-2 font-display text-base font-bold text-ink"><LifeBuoy className="h-4 w-4 text-brand" /> Support tickets</h2></div>
            {user.tickets.length === 0 ? <p className="px-5 py-6 text-xs text-muted">No support tickets from this customer.</p> : (
              <div className="divide-y divide-line">{user.tickets.map((ticket) => (
                <Link key={ticket.id} href={`/admin/tickets/${ticket.id}`} className="flex items-center gap-3 px-5 py-3.5 transition hover:bg-elevated/30">
                  <div className="min-w-0 flex-1"><p className="truncate text-xs font-bold text-ink">{ticket.subject}</p><p className="mt-0.5 font-mono text-[10px] text-muted">{ticket.ticketNumber} · {relativeTime(ticket.updatedAt)}</p></div>
                  <StatusBadge status={ticket.status} />
                </Link>
              ))}</div>
            )}
          </section>
        </div>

        <aside className="space-y-6">
          {canViewSection(viewer, 'wallets') && canViewSection(viewer, 'customers') ? (
            <div className="card-base p-5"><AdminCustomerPanel userId={user.id} status={user.status} walletUsd={Number(user.wallet?.balanceUsd ?? 0)} isSelf={viewer.id === user.id} roleKey={user.role.key} /></div>
          ) : (
            <div className="card-base"><EmptyState compact icon={Users} title="Account controls restricted" description="You do not have both customers.manage and wallets.manage permissions for account and wallet changes." /></div>
          )}
          <div className="card-base p-5 text-xs leading-relaxed text-muted">
            <h2 className="font-display text-sm font-bold text-ink">Account details</h2>
            <dl className="mt-3 space-y-2">
              <div className="flex justify-between gap-3"><dt>Phone</dt><dd className="font-semibold text-ink">{user.phone || '—'}</dd></div>
              <div className="flex justify-between gap-3"><dt>Country</dt><dd className="font-semibold text-ink">{user.country || '—'}</dd></div>
              <div className="flex justify-between gap-3"><dt>Currency</dt><dd className="font-semibold text-ink">{user.currency}</dd></div>
              <div className="flex justify-between gap-3"><dt>Email verified</dt><dd className="font-semibold text-ink">{user.emailVerifiedAt ? formatDateTime(user.emailVerifiedAt) : 'Not verified'}</dd></div>
              <div className="flex justify-between gap-3"><dt>Last sign-in</dt><dd className="font-semibold text-ink">{user.lastLoginAt ? formatDateTime(user.lastLoginAt) : 'Never'}</dd></div>
              {user.reseller && <><div className="flex justify-between gap-3"><dt>Reseller wallet</dt><dd className="font-semibold text-ink">{formatMoney(Number(user.reseller.walletBalanceUsd), 'USD')}</dd></div><div className="flex justify-between gap-3"><dt>Reseller terms</dt><dd className="font-semibold text-ink">{Number(user.reseller.wholesaleDiscountPercent)}% wholesale</dd></div></>}
              {user.affiliate && <><div className="flex justify-between gap-3"><dt>Affiliate code</dt><dd className="font-mono font-semibold text-ink">{user.affiliate.referralCode}</dd></div><div className="flex justify-between gap-3"><dt>Affiliate balance</dt><dd className="font-semibold text-ink">{formatMoney(Number(user.affiliate.balanceUsd), 'USD')}</dd></div></>}
            </dl>
          </div>
        </aside>
      </div>
    </div>
  );
}
