import Link from 'next/link';
import type { Metadata } from 'next';
import { ArrowRight, Search, Users } from 'lucide-react';
import { Badge, EmptyState, PageHeader } from '@/components/ui';
import { canViewSection, requireAdminPage } from '@/lib/admin';
import { formatDate, formatMoney } from '@/lib/format';
import { prisma } from '@/lib/prisma';
import { parsePageParams } from '@/lib/pagination';
import { Pagination } from '@/components/pagination';

export const dynamic = 'force-dynamic';
export const metadata: Metadata = { title: 'Admin Customers' };

export default async function AdminCustomersPage({ searchParams }: { searchParams: Promise<{ q?: string; page?: string; limit?: string; favorites?: string }> }) {
  const viewer = await requireAdminPage();
  if (!canViewSection(viewer, 'customers')) return <div className="card-base"><EmptyState icon={Users} title="No access" description="Your role does not include customers.manage." /></div>;
  const { q, page: pageParam, limit: limitParam, favorites } = await searchParams;
  const query = (q ?? '').trim().slice(0, 80);
  const favoriteOnly = favorites === '1';
  const { page, limit, skip, totalPages } = parsePageParams({ page: pageParam, limit: limitParam }, { defaultLimit: 25 });
  const favoriteRows = await prisma.adminFavorite.findMany({ where: { adminId: viewer.id }, select: { customerId: true } });
  const favoriteIds = new Set(favoriteRows.map((row) => row.customerId));
  const where = {
    ...(query ? { OR: [{ name: { contains: query, mode: 'insensitive' as const } }, { email: { contains: query, mode: 'insensitive' as const } }] } : {}),
    ...(favoriteOnly ? { id: { in: Array.from(favoriteIds) } } : {}),
  };
  const [users, total] = await Promise.all([
    prisma.user.findMany({
      where,
      orderBy: { createdAt: 'desc' },
      skip,
      take: limit,
      include: { role: true, wallet: { select: { balanceUsd: true } }, reseller: { select: { status: true, companyName: true } }, affiliate: { select: { status: true } }, _count: { select: { services: true, orders: true, invoices: true } } },
    }),
    prisma.user.count({ where }),
  ]);

  return (
    <div>
      <PageHeader title="Customers" description="Every account on the platform with role, status, wallet balance and service counts. Open a profile to review orders, invoices, services and apply wallet adjustments." />
      <div className="mb-5 flex flex-wrap items-center gap-3">
        <form className="flex max-w-lg flex-1 items-center gap-2" action="/admin/customers">
          {favoriteOnly && <input type="hidden" name="favorites" value="1" />}
          <div className="relative flex-1"><Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted" /><input name="q" defaultValue={query} className="input-base pl-9" placeholder="Search by name or email" aria-label="Search customers" /></div>
          <button type="submit" className="inline-flex h-10 items-center rounded-xl bg-brand px-4 text-xs font-bold text-brand-ink transition hover:bg-brand-strong">Search</button>
        </form>
        <div className="flex gap-2">
          <Link href="/admin/customers" className={`inline-flex h-10 items-center rounded-xl border px-3 text-xs font-bold ${favoriteOnly ? 'border-line bg-card text-muted' : 'border-brand bg-brand text-brand-ink'}`}>All customers</Link>
          <Link href="/admin/customers?favorites=1" className={`inline-flex h-10 items-center rounded-xl border px-3 text-xs font-bold ${favoriteOnly ? 'border-brand bg-brand text-brand-ink' : 'border-line bg-card text-muted'}`}>Favourites ({favoriteIds.size})</Link>
        </div>
      </div>
      {users.length === 0 ? (
        <div className="card-base"><EmptyState icon={Users} title="No customers found" description={query ? `No account matches “${query}”. Try a different name or email.` : 'Registered customers will appear here.'} /></div>
      ) : (
        <div className="card-base overflow-hidden">
          <div className="hidden grid-cols-[1.5fr_0.8fr_0.7fr_0.7fr_0.8fr_0.8fr_auto] gap-3 border-b border-line bg-elevated/40 px-5 py-3 text-[10px] font-bold uppercase tracking-wider text-muted lg:grid"><span>Customer</span><span>Role</span><span>Status</span><span>Services</span><span>Orders</span><span>Wallet</span><span className="w-16" /></div>
          <div className="divide-y divide-line">
            {users.map((user) => (
              <Link key={user.id} href={`/admin/customers/${user.id}`} className="grid gap-x-3 gap-y-2 px-5 py-4 transition hover:bg-elevated/30 lg:grid-cols-[1.5fr_0.8fr_0.7fr_0.7fr_0.8fr_0.8fr_auto] lg:items-center">
                <div className="flex min-w-0 items-center gap-3">
                  <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl border border-line bg-elevated text-xs font-bold text-brand">{user.name.charAt(0).toUpperCase()}</span>
                  <div className="min-w-0"><p className="truncate text-sm font-bold text-ink">{favoriteIds.has(user.id) ? '★ ' : ''}{user.name}</p><p className="truncate text-[11px] text-muted">{user.email} · joined {formatDate(user.createdAt)}</p></div>
                </div>
                <div><Badge variant={user.role.isStaff ? 'success' : 'outline'}>{user.role.name}</Badge></div>
                <div><Badge variant={user.status === 'ACTIVE' ? 'success' : 'danger'}>{user.status}</Badge></div>
                <div className="text-xs text-muted"><span className="lg:hidden">Services: </span>{user._count.services}</div>
                <div className="text-xs text-muted"><span className="lg:hidden">Orders: </span>{user._count.orders}</div>
                <div className="text-xs font-semibold text-ink"><span className="font-normal text-muted lg:hidden">Wallet: </span>{formatMoney(Number(user.wallet?.balanceUsd ?? 0), 'USD')}</div>
                <div className="flex items-center gap-1 text-xs font-bold text-brand lg:w-16 lg:justify-end">View <ArrowRight className="h-3.5 w-3.5" /></div>
              </Link>
            ))}
          </div>
        </div>
      )}
      <Pagination page={page} pages={totalPages(total)} basePath="/admin/customers" params={{ q: query || undefined, favorites: favoriteOnly ? '1' : undefined }} />
    </div>
  );
}
