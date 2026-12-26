import 'server-only';
import { prisma } from './prisma';
import { notify, notifyStaff } from './notifications';
import { suspendHostingService } from './provisioning/pterodactyl';
import { attemptAutoRenewal, computeRenewalUsd } from './renewals';
import { getWalletConfig } from './wallet';
import { enqueueEmail } from './email-queue';
import { expiryEmail, renewalReminderEmail } from './email-templates';

/**
 * Scheduled renewal cycle:
 *  1. Sends one reminder per due date for active services expiring within the next 3 days.
 *  2. On the due date, attempts an automatic wallet renewal when enabled by admin.
 *  3. Keeps the service in a grace period (admin setting) when the wallet cannot pay.
 *  4. After grace ends, suspends/expires the service and its Pterodactyl server.
 * Every charge is idempotent per (service, dueAt), so repeated cron runs never double-charge.
 */
export async function processRenewalCycle(): Promise<{
  reminded: number;
  autoRenewed: number;
  needsTopup: number;
  inGrace: number;
  expired: number;
  suspended: number;
  errors: string[];
}> {
  const now = new Date();
  const soon = new Date(now.getTime() + 3 * 86400000);
  const config = await getWalletConfig();
  const errors: string[] = [];
  let reminded = 0;
  let autoRenewed = 0;
  let needsTopup = 0;
  let inGrace = 0;
  let expired = 0;
  let suspended = 0;

  /* --------------------------- Upcoming reminders --------------------------- */
  const upcoming = await prisma.hostingService.findMany({
    where: { status: 'ACTIVE', nextDueAt: { gte: now, lte: soon } },
    include: { user: { select: { id: true, email: true, name: true } } },
  });
  for (const service of upcoming) {
    if (!service.nextDueAt) continue;
    const existing = await prisma.renewal.findFirst({ where: { serviceId: service.id, dueAt: service.nextDueAt, status: { in: ['PENDING', 'INVOICED'] } } });
    if (existing) continue;
    const amountUsd = await computeRenewalUsd(service).catch(() => 0);
    if (amountUsd <= 0) continue;
    await prisma.renewal.create({ data: { serviceId: service.id, userId: service.userId, dueAt: service.nextDueAt, amountUsd, status: 'PENDING' } });
    await notify(service.userId, {
      title: 'Renewal reminder',
      body: `${service.name} renews on ${service.nextDueAt.toLocaleDateString('en-GB')}. ${config.autoRenewEnabled ? 'Your wallet will be charged automatically on the due date.' : 'Renew early from your dashboard to avoid interruption.'}`,
      type: 'WARNING',
      link: '/dashboard/renewals',
    });
    if (service.user?.email) {
      await enqueueEmail({
        to: service.user.email,
        content: renewalReminderEmail({
          name: service.user.name,
          serviceName: service.name,
          dueDate: service.nextDueAt.toLocaleDateString('en-GB'),
          amount: `$${amountUsd.toFixed(2)} USD`,
        }),
        idempotencyKey: `renewal-reminder:${service.id}:${service.nextDueAt.toISOString()}`,
      });
    }
    reminded += 1;
  }

  /* --------------------- Due services: auto-renew / grace ------------------- */
  const due = await prisma.hostingService.findMany({
    where: { status: { in: ['ACTIVE', 'SUSPENDED', 'EXPIRED'] }, nextDueAt: { lt: now } },
    include: { pterodactylMapping: true, user: { select: { id: true, email: true, name: true } } },
    orderBy: { nextDueAt: 'asc' },
  });

  for (const service of due) {
    if (!service.nextDueAt) continue;
    try {
      // Auto-renewal also restores services that were expired while the wallet was empty.
      if (config.autoRenewEnabled && !service.cancellationRequestedAt) {
        const renewal = await attemptAutoRenewal(service.id, service.userId);
        if (renewal.status === 'RENEWED' || renewal.status === 'ALREADY_DONE') {
          if (renewal.status === 'RENEWED') {
            autoRenewed += 1;
            await prisma.renewal.updateMany({
              where: { serviceId: service.id, status: { in: ['PENDING', 'INVOICED'] }, dueAt: { lte: now } },
              data: { status: 'PAID', paidAt: now, gateway: 'auto_wallet' },
            });
          }
          continue;
        }
        if (renewal.status === 'NEEDS_TOPUP') {
          needsTopup += 1;
          const graceUntil = new Date(service.nextDueAt.getTime() + config.graceDays * 86400000);
          if (now <= graceUntil) {
            inGrace += 1;
            // One grace notice per due date, tracked with a FAILED renewal row marker is noisy; use deterministic notification check.
            const graceNotice = await prisma.auditLog.findFirst({ where: { action: 'renewal.grace_started', entity: 'HostingService', entityId: service.id, createdAt: { gte: new Date(service.nextDueAt.getTime() - 60000) } } });
            if (!graceNotice) {
              await prisma.auditLog.create({ data: { action: 'renewal.grace_started', entity: 'HostingService', entityId: service.id, metadata: { dueAt: service.nextDueAt.toISOString(), graceUntil: graceUntil.toISOString(), amountUsd: renewal.amountUsd ?? 0 } } });
              await notify(service.userId, {
                title: 'Renewal payment pending',
                body: `${service.name} is in its grace period until ${graceUntil.toLocaleDateString('en-GB')}. Add funds to your wallet to renew automatically and keep the service active.`,
                type: 'WARNING',
                link: '/dashboard/wallet',
              });
            }
            continue;
          }
        }
      }

      if (service.status !== 'ACTIVE') continue;
      const graceUntil = new Date(service.nextDueAt.getTime() + (config.autoRenewEnabled ? config.graceDays : 0) * 86400000);
      if (now <= graceUntil) {
        inGrace += 1;
        continue;
      }

      if (service.pterodactylMapping) {
        await suspendHostingService(service.id);
        suspended += 1;
      } else {
        await prisma.hostingService.update({ where: { id: service.id }, data: { status: 'EXPIRED' } });
      }
      await prisma.renewal.updateMany({ where: { serviceId: service.id, status: { in: ['PENDING', 'INVOICED'] }, dueAt: { lte: now } }, data: { status: 'FAILED' } });
      await notify(service.userId, {
        title: 'Service expired',
        body: `${service.name} passed its renewal and grace period and was suspended. Renew from the dashboard to restore it.`,
        type: 'WARNING',
        link: '/dashboard/renewals',
      });
      if (service.user?.email) {
        await enqueueEmail({
          to: service.user.email,
          content: expiryEmail({ name: service.user.name, serviceName: service.name, dueDate: service.nextDueAt.toLocaleDateString('en-GB') }),
          idempotencyKey: `service-expired:${service.id}:${service.nextDueAt.toISOString()}`,
        });
      }
      await prisma.auditLog.create({ data: { action: 'renewal.expired', entity: 'HostingService', entityId: service.id, metadata: { dueAt: service.nextDueAt.toISOString() } } });
      expired += 1;
    } catch (error) {
      const message = error instanceof Error ? error.message : 'Unknown renewal error';
      errors.push(`${service.id}: ${message}`);
    }
  }

  if (autoRenewed > 0 || expired > 0 || errors.length > 0) {
    await notifyStaff({
      title: 'Renewal cycle completed',
      body: `${autoRenewed} auto-renewed, ${expired} expired${errors.length > 0 ? `, ${errors.length} error(s) need attention` : ''}.`,
      type: errors.length > 0 ? 'WARNING' : 'INFO',
      link: '/admin/orders',
    });
  }
  return { reminded, autoRenewed, needsTopup, inGrace, expired, suspended, errors };
}
