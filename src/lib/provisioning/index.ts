import 'server-only';
import type { BillingCycle } from '@prisma/client';
import { prisma } from '../prisma';
import { notifyStaff, notify } from '../notifications';
import { BILLING_CYCLES } from '../constants';
import { addCycleDuration } from '../format';
import {
  provisionPterodactylService,
  PterodactylError,
} from './pterodactyl';
import { getSupplierAdapter } from './adapters';
import { enqueueEmail } from '../email-queue';
import { serverCredentialsEmail, serviceActivatedEmail, vpsRdpProvisionedEmail } from '../email-templates';

export class ProvisioningError extends Error {
  retryable: boolean;
  constructor(message: string, retryable = true) {
    super(message);
    this.name = 'ProvisioningError';
    this.retryable = retryable;
  }
}

type ProvisionResult = {
  skipped?: boolean;
  ok?: boolean;
  manualPending?: boolean;
  serviceIds?: string[];
  error?: string;
};

/**
 * Provisions every service on a paid order. Safe to retry:
 * the order row is locked, services with ACTIVE status are skipped, and Pterodactyl creation is idempotent.
 */
export async function provisionOrder(orderId: string): Promise<ProvisionResult> {
  const claimed = await prisma.$transaction(async (tx) => {
    await tx.$queryRaw`SELECT id FROM "Order" WHERE id = ${orderId} FOR UPDATE`;
    const order = await tx.order.findUnique({ where: { id: orderId }, include: { items: true } });
    if (!order) return null;
    if (!['PAID', 'PROVISIONING', 'PROVISIONING_FAILED'].includes(order.status)) return null;
    const staleBefore = Date.now() - 10 * 60 * 1000;
    if (order.provisioningLockAt && order.provisioningLockAt.getTime() > staleBefore) {
      return null; // another worker is provisioning right now
    }
    await tx.order.update({
      where: { id: order.id },
      data: {
        status: 'PROVISIONING',
        provisioningLockAt: new Date(),
        provisioningStartedAt: order.provisioningStartedAt ?? new Date(),
        provisioningError: null,
      },
    });
    return order;
  });
  if (!claimed) return { skipped: true };

  const services = await prisma.hostingService.findMany({ where: { orderId }, orderBy: { createdAt: 'asc' } });
  // One supplier read for the whole order instead of a lookup inside the service loop.
  const supplierRows = await prisma.supplier.findMany();
  const suppliersById = new Map(supplierRows.map((row) => [row.id, row]));
  const errors: { serviceId: string; message: string; retryable: boolean }[] = [];
  let manualPending = false;

  for (const service of services) {
    if (service.status === 'ACTIVE' || service.status === 'SUSPENDED') continue;
    const config = (service.configuration ?? {}) as Record<string, unknown>;
    const fulfillment = String(config.fulfillment ?? 'MANUAL');

    if (fulfillment === 'PTERODACTYL') {
      try {
        await provisionPterodactylService(service.id);
      } catch (error) {
        const message = error instanceof Error ? error.message : 'Pterodactyl provisioning failed.';
        const retryable = error instanceof PterodactylError ? error.status === null || error.status >= 500 || error.status === 429 : true;
        errors.push({ serviceId: service.id, message, retryable });
      }
    } else if (fulfillment === 'MANUAL') {
      manualPending = true;
    } else {
      // Supplier adapters: only implemented drivers are called. Unverified drivers never simulate success.
      const supplier = service.supplierId ? suppliersById.get(service.supplierId) ?? null : null;
      let adapter = getSupplierAdapter(supplier);
      // If the primary supplier cannot run automatically, try its configured fallback supplier.
      if (adapter.mode === 'manual' && supplier?.fallbackSupplierId) {
        const fallback = suppliersById.get(supplier.fallbackSupplierId) ?? null;
        if (fallback && fallback.isActive && fallback.autoProvision) {
          const fallbackAdapter = getSupplierAdapter(fallback);
          if (fallbackAdapter.mode === 'automated') adapter = fallbackAdapter;
        }
      }
      if (adapter.mode === 'manual') {
        manualPending = true;
        await prisma.hostingService.update({ where: { id: service.id }, data: { configuration: { ...config, fulfillment: 'MANUAL', supplierDriver: adapter.driver } as object } });
      } else {
        try {
          await adapter.provision(service.id);
        } catch (error) {
          errors.push({
            serviceId: service.id,
            message: error instanceof Error ? error.message : 'Supplier provisioning failed.',
            retryable: false,
          });
        }
      }
    }
  }

  if (errors.length > 0) {
    const message = errors.map((e) => e.message).join(' | ').slice(0, 2000);
    await prisma.order.update({
      where: { id: orderId },
      data: { status: 'PROVISIONING_FAILED', provisioningError: message, provisioningLockAt: null },
    });
    const retryable = errors.some((e) => e.retryable);
    await notifyStaff({
      title: 'Provisioning failed',
      body: `Order ${claimed.orderNumber}: ${message}`,
      type: 'ERROR',
      link: '/admin/orders',
    });
    throw new ProvisioningError(message, retryable);
  }

  if (manualPending) {
    await prisma.order.update({
      where: { id: orderId },
      data: {
        status: 'PROVISIONING',
        provisioningError: 'Awaiting manual setup by an administrator.',
        provisioningLockAt: null,
      },
    });
    await notifyStaff({
      title: 'Manual provisioning needed',
      body: `Order ${claimed.orderNumber} is paid and waits for manual server setup.`,
      type: 'WARNING',
      link: '/admin/orders',
    });
    return { manualPending: true, serviceIds: services.map((s) => s.id) };
  }

  await prisma.order.update({
    where: { id: orderId },
    data: { status: 'ACTIVE', provisioningError: null, provisioningLockAt: null },
  });
  await notify(
    claimed.userId,
    {
      title: 'Your server is ready',
      body: `Order ${claimed.orderNumber} is active. Open My Services to manage it.`,
      type: 'SUCCESS',
      link: '/dashboard/services',
    }
  );
  return { ok: true, serviceIds: services.map((s) => s.id) };
}

/** Completes a manual service after an administrator enters the delivered server details. */
export async function activateManualService(input: {
  serviceId: string;
  adminId: string;
  ipAddress: string;
  hostname?: string | null;
  username?: string | null;
  password?: string | null;
  note?: string | null;
}) {
  const service = await prisma.hostingService.findUnique({
    where: { id: input.serviceId },
    include: { order: true, pterodactylMapping: true, user: { select: { email: true, name: true } } },
  });
  if (!service) throw new ProvisioningError('Service not found.', false);
  if (service.status === 'ACTIVE') return service;
  if (service.pterodactylMapping) throw new ProvisioningError('Pterodactyl services are activated by the panel integration.', false);
  const config = (service.configuration ?? {}) as Record<string, unknown>;
  const credentialPayload = {
    ipAddress: input.ipAddress,
    hostname: input.hostname ?? null,
    username: input.username ?? null,
    password: input.password ?? null,
    note: input.note ?? null,
  };
  const { encryptSecret } = await import('../crypto');
  const cycle = (service.billingCycle in BILLING_CYCLES ? service.billingCycle : 'MONTHLY') as keyof typeof BILLING_CYCLES;
  const now = new Date();
  const updated = await prisma.hostingService.update({
    where: { id: service.id },
    data: {
      status: 'ACTIVE',
      ipAddress: input.ipAddress,
      hostname: input.hostname ?? null,
      provisionedAt: now,
      nextDueAt: addCycleDuration(now, cycle),
      credentialsEncrypted: input.username || input.password ? encryptSecret(JSON.stringify(credentialPayload)) : null,
      lastSyncedAt: now,
    },
  });
  if (service.orderId) {
    const siblings = await prisma.hostingService.findMany({ where: { orderId: service.orderId } });
    if (siblings.every((s) => s.status === 'ACTIVE' || s.status === 'SUSPENDED')) {
      await prisma.order.update({ where: { id: service.orderId }, data: { status: 'ACTIVE', provisioningLockAt: null, provisioningError: null } });
    }
  }
  await notify(service.userId, {
    title: 'Your service is active',
    body: `${service.name} is now active${service.order ? ` for order ${service.order.orderNumber}` : ''}.`,
    type: 'SUCCESS',
    link: `/dashboard/services/${service.id}`,
  });
  if (service.user?.email) {
    const link = `dashboard/services/${service.id}`;
    const provisionedContent = /vps|rdp|windows|linux|dedicated/i.test(service.name)
      ? vpsRdpProvisionedEmail({ name: service.user.name, serviceName: service.name, link, ipAddress: input.ipAddress })
      : serviceActivatedEmail({ name: service.user.name, serviceName: service.name, link });
    await enqueueEmail({ to: service.user.email, content: provisionedContent, idempotencyKey: `service-activated:${service.id}` });
    if (input.username || input.password) {
      await enqueueEmail({ to: service.user.email, content: serverCredentialsEmail({ name: service.user.name, serviceName: service.name, link }), idempotencyKey: `service-credentials:${service.id}` });
    }
  }
  void config;
  return updated;
}
