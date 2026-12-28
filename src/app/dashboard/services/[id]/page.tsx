import Link from 'next/link';
import { notFound, redirect } from 'next/navigation';
import type { Metadata } from 'next';
import { ArrowLeft, Gamepad2, LifeBuoy, Server } from 'lucide-react';
import { CancelServiceButton, RenewButton } from '@/components/service-actions';
import { Badge, ButtonLink, EmptyState, PageHeader, StatusBadge } from '@/components/ui';
import { SoulixerServicePanel } from '@/components/soulixer/service-panel';
import { ServiceDetailClient, type ServiceDetailData } from '@/components/service-detail-client';
import { can, getViewer, isStaff } from '@/lib/auth';
import { checkServiceOperation, findServiceOperation, isSoulixerAdmin } from '@/lib/soulixer-ops';
import { SERVICE_STATUS_LABELS, type CurrencyCode } from '@/lib/constants';
import { getEffectiveRates } from '@/lib/currency';
import { formatMoney, roundMoney, titleCase } from '@/lib/format';
import { prisma } from '@/lib/prisma';

export const dynamic = 'force-dynamic';
export const metadata: Metadata = { title: 'Service Details' };

export default async function ServiceDetailPage({ params }: { params: Promise<{ id: string }> }) {
  const viewer = await getViewer();
  if (!viewer) redirect('/login');
  const { id } = await params;

  // Soulixer services use their numeric Soulixer service ID. Access is checked here on the server.
  if (/^\d+$/.test(id)) {
    const serviceId = Number(id);
    const assignment = await prisma.soulixerAssignment.findUnique({ where: { serviceId } });
    const ctx = {
      userId: viewer.id,
      roleKey: viewer.role.key,
      isStaff: isStaff(viewer),
      canManageCustomers: can(viewer, 'customers.manage'),
      assignment: assignment ? { userId: assignment.userId, status: assignment.status } : null,
    };
    const operation = findServiceOperation('GET', []);
    const access = operation ? checkServiceOperation(ctx, operation) : null;
    if (!access || !access.allowed) {
      if (!access || access.status === 404) notFound();
      return (
        <div className="card-base">
          <EmptyState icon={Server} title="Service unavailable" description={access.reason} action={<ButtonLink href="/dashboard/services" size="md">Back to services</ButtonLink>} />
        </div>
      );
    }
    return (
      <div>
        <Link href="/dashboard/services" className="mb-4 inline-flex items-center gap-1.5 text-sm font-semibold text-muted transition hover:text-ink">
          <ArrowLeft className="h-4 w-4" aria-hidden="true" /> All services
        </Link>
        <SoulixerServicePanel
          serviceId={serviceId}
          serviceName={assignment?.name ?? `Soulixer service #${serviceId}`}
          canAdmin={isSoulixerAdmin(ctx)}
          ownerOverride={access.ownerOverride}
        />
      </div>
    );
  }

  const service = await prisma.hostingService.findFirst({
    where: { id, userId: viewer.id, archivedAt: null },
    include: { pterodactylPanel: true, pterodactylMapping: true, product: true },
  });
  if (!service) notFound();
  const [ratesResult, invoice] = await Promise.all([
    getEffectiveRates(),
    service.invoiceId ? prisma.invoice.findUnique({ where: { id: service.invoiceId }, select: { invoiceNumber: true } }) : Promise.resolve(null),
  ]);
  const currency = viewer.currency as CurrencyCode;
  const rate = ratesResult.rates[currency] || 1;
  const config = (service.configuration ?? {}) as Record<string, unknown>;
  const renewalUsd = Number(config.renewalBaseUsd ?? 0) || Number(service.price) / Math.max(Number(service.orderId ? rate : 1), 0.0001);
  const isGame = service.type === 'GAME_SERVER' || service.type === 'MINECRAFT';
  const panel = service.pterodactylPanel;
  let connectionAddress: string | null = null;
  if (panel && service.pterodactylMapping) {
    const nodes = (panel.nodesJson as { allocations?: { id: number; ip: string; port: number }[] }[]) ?? [];
    for (const node of nodes) {
      const alloc = node.allocations?.find((a) => a.id === service.pterodactylMapping?.allocationId);
      if (alloc) {
        connectionAddress = `${alloc.ip}:${alloc.port}`;
        break;
      }
    }
  }

  const data: ServiceDetailData = {
    id: service.id,
    name: service.name,
    type: service.type,
    status: service.status,
    location: service.location,
    operatingSystem: service.operatingSystem,
    ipAddress: service.ipAddress,
    hostname: service.hostname,
    cpuCores: Number(service.cpuCores),
    memoryMb: service.memoryMb,
    diskMb: service.diskMb,
    bandwidthTb: service.bandwidthTb,
    billingCycle: service.billingCycle,
    price: Number(service.price),
    currency: service.currency,
    nextDueAt: service.nextDueAt?.toISOString() ?? null,
    provisionedAt: service.provisionedAt?.toISOString() ?? null,
    createdAt: service.createdAt.toISOString(),
    cancellationRequestedAt: service.cancellationRequestedAt?.toISOString() ?? null,
    orderNumber: service.orderId ? (await prisma.order.findUnique({ where: { id: service.orderId }, select: { orderNumber: true } }))?.orderNumber ?? null : null,
    invoiceNumber: invoice?.invoiceNumber ?? null,
    hasExternal: Boolean(service.externalId),
    hasMapping: Boolean(service.pterodactylMapping),
    hasClientKey: Boolean(panel?.clientKeyEncrypted),
    hasCredentials: Boolean(service.credentialsEncrypted),
    connectionAddress,
    renewalUsd,
    renewalDisplay: formatMoney(roundMoney(renewalUsd * rate), currency),
    panelName: panel?.name ?? null,
    isGame,
  };

  const canRenew = Boolean(service.nextDueAt) && !['CANCELLED', 'TERMINATED'].includes(service.status) && !service.cancellationRequestedAt;
  const canCancel = !['CANCELLED', 'TERMINATED'].includes(service.status) && !service.cancellationRequestedAt;

  return (
    <div>
      <Link href="/dashboard/services" className="mb-4 inline-flex items-center gap-1.5 text-sm font-semibold text-muted transition hover:text-ink">
        <ArrowLeft className="h-4 w-4" /> All services
      </Link>
      <PageHeader
        eyebrow={isGame ? 'Game server' : 'Hosted service'}
        title={service.name}
        description={service.status === 'ACTIVE' ? 'Your service is active. Use the controls below to manage it.' : 'Live controls appear when the provider connection is available.'}
        actions={
          <>
            {canRenew && <RenewButton serviceId={service.id} size="md" variant={['SUSPENDED', 'EXPIRED'].includes(service.status) ? 'primary' : 'secondary'} label={['SUSPENDED', 'EXPIRED'].includes(service.status) ? 'Renew now' : 'Renew with wallet'} />}
            {canCancel && <CancelServiceButton serviceId={service.id} />}
            <ButtonLink href={`/dashboard/tickets/new?service=${service.id}`} variant="secondary" size="md"><LifeBuoy className="h-4 w-4" /> Get help</ButtonLink>
          </>
        }
      >
        <div className="mt-3 flex flex-wrap items-center gap-2">
          <StatusBadge status={service.status} label={SERVICE_STATUS_LABELS[service.status] ?? titleCase(service.status)} />
          {service.cancellationRequestedAt && <Badge variant="warning">Cancellation requested</Badge>}
          {isGame ? <Badge variant="outline"><Gamepad2 className="h-3 w-3" /> {service.operatingSystem ?? 'Game server'}</Badge> : <Badge variant="outline"><Server className="h-3 w-3" /> {service.operatingSystem ?? 'Server'}</Badge>}
        </div>
      </PageHeader>

      <ServiceDetailClient data={data} />
    </div>
  );
}
