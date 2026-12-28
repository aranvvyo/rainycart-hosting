import type { Metadata } from 'next';
import { Server } from 'lucide-react';
import { AdminSoulixerPanel, type AdminSoulixerProps } from '@/components/soulixer/admin-panel';
import { EmptyState, PageHeader } from '@/components/ui';
import { canViewSection, requireAdminPage } from '@/lib/admin';
import { prisma } from '@/lib/prisma';
import { listAllSoulixerServices, SoulixerError } from '@/lib/soulixer';

export const dynamic = 'force-dynamic';
export const metadata: Metadata = { title: 'Admin Soulixer Services' };

export default async function AdminSoulixerPage({ searchParams }: { searchParams: Promise<{ q?: string }> }) {
  const viewer = await requireAdminPage();
  if (!canViewSection(viewer, 'soulixer')) {
    return (
      <div className="card-base">
        <EmptyState icon={Server} title="No access" description="Your role does not include customer management, which is required to manage Soulixer services." />
      </div>
    );
  }
  const { q } = await searchParams;
  const query = (q ?? '').trim().slice(0, 80);

  const [assignments, requests, customers, orders, remote] = await Promise.all([
    prisma.soulixerAssignment.findMany({ orderBy: { createdAt: 'desc' }, take: 200, include: { user: { select: { name: true, email: true } } } }),
    prisma.soulixerOrderRequest.findMany({ where: { status: 'PENDING' }, orderBy: { createdAt: 'asc' }, take: 100, include: { user: { select: { name: true, email: true } } } }),
    prisma.user.findMany({
      where: query ? { OR: [{ name: { contains: query, mode: 'insensitive' } }, { email: { contains: query, mode: 'insensitive' } }] } : {},
      orderBy: { createdAt: 'desc' },
      take: 25,
      select: { id: true, name: true, email: true, status: true, role: { select: { key: true } }, wallet: { select: { balanceUsd: true } } },
    }),
    prisma.order.findMany({ where: { status: { in: ['PENDING_PAYMENT', 'FAILED'] } }, orderBy: { createdAt: 'desc' }, take: 20, include: { user: { select: { name: true, email: true } } } }),
    listAllSoulixerServices()
      .then((services) => ({ services, error: null as string | null }))
      .catch((error: unknown) => ({ services: [], error: error instanceof SoulixerError ? error.message : 'Could not load the Soulixer service list.' })),
  ]);

  const props: AdminSoulixerProps = {
    services: remote.services.map((service) => ({ id: service.id, name: service.name, product: service.product, status: service.status, expires_at: service.expires_at })),
    servicesError: remote.error,
    assignments: assignments.map((row) => ({ id: row.id, serviceId: row.serviceId, name: row.name, status: row.status, userId: row.userId, user: { name: row.user.name, email: row.user.email } })),
    requests: requests.map((row) => ({ id: row.id, serviceName: row.serviceName, note: row.note, status: row.status, createdAt: row.createdAt.toISOString(), user: { name: row.user.name, email: row.user.email } })),
    customers: customers.map((row) => ({ id: row.id, name: row.name, email: row.email, status: row.status, roleKey: row.role.key, walletUsd: Number(row.wallet?.balanceUsd ?? 0) })),
    orders: orders.map((row) => ({ id: row.id, orderNumber: row.orderNumber, status: row.status, total: Number(row.total), currency: row.currency, user: { name: row.user.name, email: row.user.email } })),
    isOwner: viewer.role.key === 'SUPER_ADMIN',
    query,
  };

  return (
    <div>
      <PageHeader
        title="Soulixer Services"
        description="Assign purchased Soulixer services to Swappy customers, review service requests, and manage customer balances, status, and unpaid orders. Owner accounts can open any service, even when it is not assigned to them."
      />
      <AdminSoulixerPanel {...props} />
    </div>
  );
}
