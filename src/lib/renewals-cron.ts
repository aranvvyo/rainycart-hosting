import 'server-only';
import { prisma } from './prisma';
import { notify, notifyStaff } from './notifications';
import { suspendHostingService } from './provisioning/pterodactyl';

/**
 * Scheduled renewal cycle:
 *  - Sends one reminder per due date for active services expiring within the next 3 days.
 *  - Marks services whose due date has passed as EXPIRED and suspends mapped Pterodactyl servers.
 * It never charges a wallet automatically and never invents a renewal payment.
 */
export async function processRenewalCycle(): Promise<{ reminded: number; expired: number; suspended: number; errors: string[] }> {
  const now = new Date();
  const soon = new Date(now.getTime() + 3 * 86400000);
  const errors: string[] = [];
  let reminded = 0;
  let expired = 0;
  let suspended = 0;

  const upcoming = await prisma.hostingService.findMany({ where: { status: 'ACTIVE', nextDueAt: { gte: now, lte: soon } }, include: { user: { select: { id: true } } } });
  for (const service of upcoming) {
    if (!service.nextDueAt) continue;
    const existing = await prisma.renewal.findFirst({ where: { serviceId: service.id, dueAt: service.nextDueAt, status: { in: ['PENDING', 'INVOICED'] } } });
    if (existing) continue;
    const config = (service.configuration ?? {}) as Record<string, unknown>;
    const amountUsd = Number(config.renewalBaseUsd ?? 0);
    if (amountUsd <= 0) continue;
    await prisma.renewal.create({ data: { serviceId: service.id, userId: service.userId, dueAt: service.nextDueAt, amountUsd, status: 'PENDING' } });
    await notify(service.userId, { title: 'Renewal reminder', body: `${service.name} renews on ${service.nextDueAt.toLocaleDateString('en-GB')}. Renew early from your dashboard to avoid interruption.`, type: 'WARNING', link: '/dashboard/renewals' });
    reminded += 1;
  }

  const overdue = await prisma.hostingService.findMany({ where: { status: 'ACTIVE', nextDueAt: { lt: now } }, include: { pterodactylMapping: true } });
  for (const service of overdue) {
    try {
      if (service.pterodactylMapping) {
        await suspendHostingService(service.id);
        suspended += 1;
      } else {
        await prisma.hostingService.update({ where: { id: service.id }, data: { status: 'EXPIRED' } });
      }
      await prisma.renewal.updateMany({ where: { serviceId: service.id, status: { in: ['PENDING', 'INVOICED'] }, dueAt: { lt: now } }, data: { status: 'FAILED' } });
      await notify(service.userId, { title: 'Service expired', body: `${service.name} passed its renewal date and was suspended. Renew from the dashboard to restore it.`, type: 'WARNING', link: '/dashboard/renewals' });
      expired += 1;
    } catch (error) {
      const message = error instanceof Error ? error.message : 'Unknown renewal error';
      errors.push(`${service.id}: ${message}`);
    }
  }

  if (expired > 0 || errors.length > 0) {
    await notifyStaff({ title: 'Renewal cycle completed', body: `${expired} service${expired === 1 ? '' : 's'} expired${errors.length > 0 ? `, ${errors.length} error(s) need attention` : ''}.`, type: errors.length > 0 ? 'WARNING' : 'INFO', link: '/admin/orders' });
  }
  return { reminded, expired, suspended, errors };
}
