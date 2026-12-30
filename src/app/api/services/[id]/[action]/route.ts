import { NextRequest } from 'next/server';
import { z } from 'zod';
import { getCurrentUser, verifyCsrf } from '@/lib/auth';
import { decryptSecret } from '@/lib/crypto';
import { audit, fail, getClientIp, ok, rateLimit, tooMany } from '@/lib/http';
import { notifyStaff } from '@/lib/notifications';
import { prisma } from '@/lib/prisma';
import {
  createServiceBackup,
  deleteServiceBackup,
  getServiceActivity,
  getServiceBackups,
  getServiceFiles,
  getServiceResources,
  getServiceStartup,
  getServiceWebsocket,
  powerService,
  PterodactylError,
  reinstallService,
  sendServiceCommand,
  updateServiceStartupVariable,
} from '@/lib/provisioning/pterodactyl';
import { renewServiceWithWallet, RenewalError } from '@/lib/renewals';
import { generateTicketNumber } from '@/lib/tickets';
import { logError } from '@/lib/logger';

export const dynamic = 'force-dynamic';

const ptError = (error: unknown) => {
  if (error instanceof PterodactylError) return fail(error.message, error.status && error.status >= 400 && error.status < 600 ? error.status : 502);
  logError("services.action", error);
  return fail('The provider request failed. Please try again.', 502);
};

async function ownedService(id: string, userId: string) {
  return prisma.hostingService.findFirst({ where: { id, userId, archivedAt: null }, include: { pterodactylMapping: true } });
}

export async function GET(request: NextRequest, context: { params: Promise<{ id: string; action: string }> }) {
  const user = await getCurrentUser();
  if (!user) return fail('Sign in to continue.', 401);
  const { id, action } = await context.params;
  const limited = await rateLimit(`service-get:${user.id}:${id}`, 90, 60 * 1000);
  if (!limited.allowed) return tooMany(limited.retryAfter);
  const service = await ownedService(id, user.id);
  if (!service) return fail('Service not found.', 404);

  try {
    switch (action) {
      case 'metrics':
        if (!service.pterodactylMapping && !service.externalId) return fail('Live metrics are only available for Pterodactyl game servers.', 409);
        return ok(await getServiceResources(id));
      case 'activity':
        if (!service.externalId) return fail('Activity logs are only available for Pterodactyl game servers.', 409);
        return ok({ activity: await getServiceActivity(id) });
      case 'console':
        if (!service.externalId) return fail('This service has no console.', 409);
        return ok(await getServiceWebsocket(id));
      case 'backups':
        if (!service.externalId) return fail('Backups are only available for Pterodactyl game servers.', 409);
        return ok({ backups: await getServiceBackups(id) });
      case 'startup':
        if (!service.externalId) return fail('Startup settings are only available for Pterodactyl game servers.', 409);
        return ok(await getServiceStartup(id));
      case 'files':
        if (!service.externalId) return fail('File listing is only available for Pterodactyl game servers.', 409);
        return ok({ files: await getServiceFiles(id, request.nextUrl.searchParams.get('directory') || '/') });
      default:
        return fail('Unknown service action.', 404);
    }
  } catch (error) {
    return ptError(error);
  }
}

export async function POST(request: NextRequest, context: { params: Promise<{ id: string; action: string }> }) {
  const user = await getCurrentUser();
  if (!user) return fail('Sign in to continue.', 401);
  if (!verifyCsrf(request)) return fail('Cross-site request blocked.', 403);
  const { id, action } = await context.params;
  const limited = await rateLimit(`service-post:${user.id}:${id}`, 40, 60 * 1000);
  if (!limited.allowed) return tooMany(limited.retryAfter);
  const service = await ownedService(id, user.id);
  if (!service) return fail('Service not found.', 404);
  const body = await request.json().catch(() => ({}));
  const ip = getClientIp(request);

  try {
    switch (action) {
      case 'power': {
        const parsed = z.object({ signal: z.enum(['start', 'stop', 'restart', 'kill']) }).safeParse(body);
        if (!parsed.success) return fail('Choose a valid power action.', 422);
        await powerService(id, parsed.data.signal);
        await audit({ userId: user.id, action: `service.power.${parsed.data.signal}`, entity: 'HostingService', entityId: id, ip });
        return ok({ signal: parsed.data.signal });
      }
      case 'command': {
        const parsed = z.object({ command: z.string().trim().min(1).max(1000) }).safeParse(body);
        if (!parsed.success) return fail('Enter a console command.', 422);
        await sendServiceCommand(id, parsed.data.command);
        await audit({ userId: user.id, action: 'service.command', entity: 'HostingService', entityId: id, metadata: { command: parsed.data.command.slice(0, 200) }, ip });
        return ok({ sent: true });
      }
      case 'reinstall': {
        if (service.status === 'SUSPENDED') return fail('This server is suspended. Renew or contact support first.', 409);
        await reinstallService(id, { via: 'customer' });
        await audit({ userId: user.id, action: 'service.reinstall_requested', entity: 'HostingService', entityId: id, ip });
        return ok({ requested: true });
      }
      case 'backups-create': {
        const parsed = z.object({ name: z.string().trim().max(100).optional() }).safeParse(body);
        const backup = await createServiceBackup(id, parsed.success ? parsed.data.name : undefined);
        await audit({ userId: user.id, action: 'service.backup_created', entity: 'HostingService', entityId: id, metadata: { uuid: backup.uuid }, ip });
        return ok(backup);
      }
      case 'backups-delete': {
        const parsed = z.object({ uuid: z.string().min(4).max(80) }).safeParse(body);
        if (!parsed.success) return fail('Backup identifier is missing.', 422);
        await deleteServiceBackup(id, parsed.data.uuid);
        await audit({ userId: user.id, action: 'service.backup_deleted', entity: 'HostingService', entityId: id, metadata: { uuid: parsed.data.uuid }, ip });
        return ok({ deleted: true });
      }
      case 'startup-variable': {
        const parsed = z.object({ key: z.string().regex(/^[A-Z0-9_]{1,80}$/), value: z.string().max(500) }).safeParse(body);
        if (!parsed.success) return fail('Check the variable name and value.', 422);
        await updateServiceStartupVariable(id, parsed.data.key, parsed.data.value);
        await audit({ userId: user.id, action: 'service.startup_updated', entity: 'HostingService', entityId: id, metadata: { key: parsed.data.key }, ip });
        return ok({ updated: true });
      }
      case 'cancel': {
        if (['CANCELLED', 'TERMINATED'].includes(service.status)) return fail('This service is already cancelled.', 409);
        if (service.cancellationRequestedAt) return ok({ alreadyRequested: true, requestedAt: service.cancellationRequestedAt.toISOString() });
        const ticketNumber = generateTicketNumber();
        await prisma.$transaction(async (tx) => {
          await tx.hostingService.update({ where: { id }, data: { cancellationRequestedAt: new Date() } });
          await tx.supportTicket.create({
            data: {
              ticketNumber,
              userId: user.id,
              subject: `Cancellation request — ${service.name}`,
              department: 'Billing',
              priority: 'MEDIUM',
              status: 'OPEN',
              serviceId: service.id,
              messages: {
                create: {
                  userId: user.id,
                  isStaff: false,
                  body: `I request cancellation of service "${service.name}" (${service.id}). Please confirm the effective date and any final billing.`,
                },
              },
            },
          });
        });
        await notifyStaff({
          title: 'Cancellation requested',
          body: `${user.name} requested cancellation of "${service.name}". Ticket ${ticketNumber}.`,
          type: 'WARNING',
          link: '/admin/tickets',
        });
        await audit({ userId: user.id, action: 'service.cancel_requested', entity: 'HostingService', entityId: id, metadata: { ticketNumber }, ip });
        return ok({ requested: true, ticketNumber });
      }
      case 'renew': {
        const parsed = z.object({ method: z.literal('wallet').optional() }).safeParse(body);
        if (!parsed.success) return fail('Only wallet renewal is available from the dashboard.', 422);
        const result = await renewServiceWithWallet({ userId: user.id, serviceId: id });
        await audit({ userId: user.id, action: 'service.renewed', entity: 'HostingService', entityId: id, metadata: { invoiceNumber: result.invoiceNumber, amountUsd: result.amountUsd }, ip });
        return ok(result);
      }
      case 'reveal': {
        const limitedReveal = await rateLimit(`reveal:${user.id}:${id}`, 8, 60 * 1000);
        if (!limitedReveal.allowed) return tooMany(limitedReveal.retryAfter);
        if (!service.credentialsEncrypted) return fail('No stored credentials exist for this service. Pterodactyl servers are managed from this dashboard.', 404);
        try {
          const credentials = JSON.parse(decryptSecret(service.credentialsEncrypted)) as Record<string, unknown>;
          await audit({ userId: user.id, action: 'service.credentials_revealed', entity: 'HostingService', entityId: id, ip });
          return ok({ credentials });
        } catch {
          return fail('Stored credentials could not be decrypted. Contact support.', 500);
        }
      }
      default:
        return fail('Unknown service action.', 404);
    }
  } catch (error) {
    if (error instanceof RenewalError) return fail(error.message, error.status);
    return ptError(error);
  }
}
