import { NextRequest, NextResponse } from 'next/server';
import { z } from 'zod';
import { can, getCurrentUser, isStaff, verifyCsrf, type AuthUser } from '@/lib/auth';
import { audit, fail, getClientIp, ok, rateLimit, tooMany } from '@/lib/http';
import { prisma } from '@/lib/prisma';
import { SoulixerError, soulixerRequest } from '@/lib/soulixer';
import { canRevealPasswords, checkServiceOperation, customerSafeError, requiresAdminForPayload, scrubForCustomer, stripProxyFields, findServiceOperation, isSoulixerAdmin, type AccessContext } from '@/lib/soulixer-ops';
import { orderRequestCreateSchema, validateOperationBody, validateOperationQuery } from '@/lib/soulixer-validation';
import { createServiceRequest } from '@/lib/soulixer-admin';
import { logError } from '@/lib/logger';

export const dynamic = 'force-dynamic';

const REVEAL_BODY = z.object({ confirmation: z.literal('CONFIRM') });
const UPSTREAM_CONFIRMED_KEYS = new Set(['power-kill', 'backups-restore', 'settings-reinstall', 'software-change']);

function accessContextFor(user: AuthUser, assignment: { userId: string; status: string } | null): AccessContext {
  return {
    userId: user.id,
    roleKey: user.role.key,
    isStaff: isStaff(user),
    canManageCustomers: can(user, 'customers.manage'),
    assignment,
  };
}

/** Staff see the full upstream message. Customers get neutral text that never names the supplier. */
function errorResponse(error: unknown, fallback: string, isStaff: boolean) {
  if (error instanceof SoulixerError) {
    const headers: Record<string, string> = {};
    if (error.status === 429 && error.retryAfter) headers['Retry-After'] = String(error.retryAfter);
    const message = isStaff ? error.message : customerSafeError(error.status);
    if (!isStaff) logError('game-services.upstream', new Error('upstream provider error'), { upstreamStatus: error.upstreamStatus ?? null, status: error.status });
    return NextResponse.json({ ok: false, error: message }, { status: error.status, headers });
  }
  logError('game-services.request_failed', error instanceof Error ? error : new Error('unknown error'));
  return fail(isStaff ? fallback : 'This action could not be completed. Try again shortly.', 500);
}

async function writeRateLimit(userId: string) {
  return rateLimit(`soulixer-write:${userId}`, 60, 60 * 1000);
}

type RouteContext = { params: Promise<{ path: string[] }> };

export async function GET(request: NextRequest, context: RouteContext) {
  const user = await getCurrentUser();
  if (!user) return fail('Sign in first.', 401);
  const { path } = await context.params;

  // List the services assigned to this customer in the Swappy database.
  if (path.length === 1 && path[0] === 'services') {
    const assignments = await prisma.soulixerAssignment.findMany({
      where: { userId: user.id, status: { in: ['ACTIVE', 'PAUSED'] } },
      orderBy: { createdAt: 'desc' },
    });
    return ok(assignments.map(serializeAssignment));
  }

  // Customer service requests.
  if (path.length === 1 && path[0] === 'requests') {
    const requests = await prisma.soulixerOrderRequest.findMany({ where: { userId: user.id }, orderBy: { createdAt: 'desc' }, take: 30 });
    return ok(requests);
  }

  if (path[0] === 'services' && path[1]) return handleServiceRequest(request, user, path[1], path.slice(2));
  return fail('Unknown resource.', 404);
}

export async function POST(request: NextRequest, context: RouteContext) {
  const user = await getCurrentUser();
  if (!user) return fail('Sign in first.', 401);
  if (!verifyCsrf(request)) return fail('Cross-site request blocked.', 403);
  const { path } = await context.params;

  if (path.length === 1 && path[0] === 'requests') {
    const limited = await rateLimit(`soulixer-request:${user.id}`, 10, 60 * 60 * 1000);
    if (!limited.allowed) return tooMany(limited.retryAfter);
    const body = await request.json().catch(() => null);
    const parsed = orderRequestCreateSchema.safeParse(body);
    if (!parsed.success) return fail(parsed.error.issues[0]?.message ?? 'Check the request form.', 422);
    const created = await createServiceRequest({ userId: user.id, serviceName: parsed.data.serviceName, note: parsed.data.note ?? null, ip: getClientIp(request) });
    return ok(created, 201);
  }

  if (path[0] === 'services' && path[1]) return handleServiceRequest(request, user, path[1], path.slice(2));
  return fail('Unknown resource.', 404);
}

export async function PUT(request: NextRequest, context: RouteContext) {
  return handleMutation(request, context, 'PUT');
}

export async function PATCH(request: NextRequest, context: RouteContext) {
  return handleMutation(request, context, 'PATCH');
}

export async function DELETE(request: NextRequest, context: RouteContext) {
  return handleMutation(request, context, 'DELETE');
}

async function handleMutation(request: NextRequest, context: RouteContext, method: 'PUT' | 'PATCH' | 'DELETE') {
  const user = await getCurrentUser();
  if (!user) return fail('Sign in first.', 401);
  if (!verifyCsrf(request)) return fail('Cross-site request blocked.', 403);
  const { path } = await context.params;
  if (path[0] === 'services' && path[1]) return handleServiceRequest(request, user, path[1], path.slice(2), method);
  return fail('Unknown resource.', 404);
}

function serializeAssignment(row: {
  id: string;
  serviceId: number;
  name: string;
  uuid: string | null;
  product: string | null;
  status: string;
  expiresAt: Date | null;
  createdAt: Date;
}) {
  return {
    id: row.id,
    serviceId: row.serviceId,
    name: row.name,
    uuid: row.uuid,
    product: row.product,
    status: row.status,
    expiresAt: row.expiresAt?.toISOString() ?? null,
    createdAt: row.createdAt.toISOString(),
  };
}

async function handleServiceRequest(request: NextRequest, user: AuthUser, serviceRaw: string, subpath: string[], methodOverride?: 'PUT' | 'PATCH' | 'DELETE') {
  const serviceId = Number(serviceRaw);
  if (!/^\d+$/.test(serviceRaw) || !Number.isSafeInteger(serviceId) || serviceId <= 0) return fail('Choose a valid service.', 422);
  const method = (methodOverride ?? request.method).toUpperCase();

  const assignmentRow = await prisma.soulixerAssignment.findUnique({ where: { serviceId } });
  const ctx = accessContextFor(user, assignmentRow ? { userId: assignmentRow.userId, status: assignmentRow.status } : null);

  // Explicit admin reveal of database passwords. Never part of the normal list response.
  if (method === 'POST' && subpath.length === 2 && subpath[0] === 'databases' && subpath[1] === 'reveal') {
    const limited = await writeRateLimit(user.id);
    if (!limited.allowed) return tooMany(limited.retryAfter);
    if (!canRevealPasswords(ctx)) return fail('Only administrators can reveal database passwords.', 403);
    const body = await request.json().catch(() => null);
    const parsed = REVEAL_BODY.safeParse(body);
    if (!parsed.success) return fail('Type CONFIRM to reveal database passwords.', 422);
    // Access rule still applies: the caller must be the owner (SUPER_ADMIN) or have an active assignment.
    const access = checkServiceOperation(ctx, { key: 'databases-list', method: 'GET', subpath: ['databases'], permission: 'services:databases', destructive: false, adminOnly: false, confirm: false, summary: '' });
    if (!access.allowed) return fail(access.reason, access.status);
    const ip = getClientIp(request);
    try {
      const result = await soulixerRequest<unknown[]>('GET', `/services/${serviceId}/databases`);
      await audit({
        userId: user.id,
        action: 'soulixer.database_passwords_revealed',
        entity: 'SoulixerService',
        entityId: String(serviceId),
        metadata: { result: 'success', count: Array.isArray(result.data) ? result.data.length : 0, ownerOverride: access.ownerOverride },
        ip,
      });
      return ok({ databases: scrubForCustomer(result.data ?? []) });
    } catch (error) {
      await audit({
        userId: user.id,
        action: 'soulixer.database_passwords_revealed',
        entity: 'SoulixerService',
        entityId: String(serviceId),
        metadata: { result: 'failure', status: error instanceof SoulixerError ? error.status : 500 },
        ip,
      });
      return errorResponse(error, 'Could not reveal database passwords.', ctx.isStaff);
    }
  }

  const operation = findServiceOperation(method, subpath);
  if (!operation) return fail('Unknown service operation.', 404);

  const access = checkServiceOperation(ctx, operation);
  if (!access.allowed) return fail(access.reason, access.status);

  const isWrite = operation.method !== 'GET';
  if (isWrite) {
    const limited = await writeRateLimit(user.id);
    if (!limited.allowed) return tooMany(limited.retryAfter);
  }

  let body: Record<string, unknown> = {};
  if (operation.method !== 'GET' && operation.method !== 'DELETE') {
    const raw = await request.json().catch(() => null);
    const validated = validateOperationBody(operation.key, operation.method, raw ?? {});
    if (!validated.ok) return fail(validated.message, 422);
    body = validated.data;
    if (requiresAdminForPayload(operation, body) && !isSoulixerAdmin(ctx)) {
      return fail('Reinstalling during a software change is available only to administrators.', 403);
    }
  }

  const queryResult = validateOperationQuery(operation.key, new URL(request.url));
  if (!queryResult.ok) return fail(queryResult.message, 422);

  let forwardBody: Record<string, unknown> | undefined;
  if (operation.method !== 'GET' && operation.method !== 'DELETE') {
    forwardBody = stripProxyFields(body);
    if (UPSTREAM_CONFIRMED_KEYS.has(operation.key)) forwardBody.confirmed = true;
    if (forwardBody.description === null) delete forwardBody.description;
  }

  const upstreamPath = `/services/${serviceId}${operation.subpath.length > 0 ? `/${operation.subpath.join('/')}` : ''}`;
  const ip = getClientIp(request);
  const started = Date.now();
  try {
    const result = await soulixerRequest<unknown>(operation.method, upstreamPath, {
      query: queryResult.query,
      body: forwardBody,
    });
    let data = result.data;
    if (operation.key === 'databases-list' && Array.isArray(data)) {
      // Customers never receive database passwords from the list endpoint.
      data = data.map((row) => {
        if (!row || typeof row !== 'object') return row;
        const { password: _password, ...safe } = row as Record<string, unknown>;
        return safe;
      });
    }
    if (isWrite) {
      await audit({
        userId: user.id,
        action: `soulixer.${operation.key}`,
        entity: 'SoulixerService',
        entityId: String(serviceId),
        metadata: {
          method: operation.method,
          operation: operation.key,
          serviceId,
          result: 'success',
          ownerOverride: access.ownerOverride,
          adminOverride: operation.adminOnly,
          durationMs: Date.now() - started,
        },
        ip,
      });
    }
    if (operation.key === 'backups-list' || operation.key === 'activity-list') {
      return ok({ items: Array.isArray(data) ? scrubForCustomer(data) : [], meta: result.meta ?? null });
    }
    const safe = ctx.isStaff ? data : scrubForCustomer(data);
    return ok(safe ?? null, operation.method === 'POST' && operation.key === 'power' ? 202 : 200);
  } catch (error) {
    if (isWrite) {
      await audit({
        userId: user.id,
        action: `soulixer.${operation.key}`,
        entity: 'SoulixerService',
        entityId: String(serviceId),
        metadata: {
          method: operation.method,
          operation: operation.key,
          serviceId,
          result: 'failure',
          upstreamStatus: error instanceof SoulixerError ? error.upstreamStatus : null,
          status: error instanceof SoulixerError ? error.status : 500,
          ownerOverride: access.ownerOverride,
          durationMs: Date.now() - started,
        },
        ip,
      });
    }
    return errorResponse(error, 'The request failed.', ctx.isStaff);
  }
}
