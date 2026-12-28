import { z } from 'zod';

/** Native Pterodactyl subuser permissions accepted by the Soulixer spec. */
export const NATIVE_SUBUSER_PERMISSIONS = [
  'websocket.connect',
  'control.console',
  'control.start',
  'control.stop',
  'control.restart',
  'database.read',
  'database.create',
  'database.update',
  'database.delete',
  'database.view_password',
  'schedule.read',
  'schedule.create',
  'schedule.update',
  'schedule.delete',
  'user.read',
  'user.create',
  'user.update',
  'user.delete',
  'backup.read',
  'backup.create',
  'backup.delete',
  'backup.download',
  'backup.restore',
  'allocation.read',
  'allocation.create',
  'allocation.update',
  'allocation.delete',
  'file.read',
  'file.read-content',
  'file.create',
  'file.update',
  'file.delete',
  'file.archive',
  'file.sftp',
  'startup.read',
  'startup.update',
  'startup.docker-image',
  'settings.rename',
  'settings.reinstall',
  'activity.read',
] as const;

const CONFIRMATION = z.literal('CONFIRM', { errorMap: () => ({ message: 'Type CONFIRM to confirm this action.' }) });
const rootPath = z.string().trim().min(1).max(2048);
const singleName = z.string().trim().min(1).max(2048);
const fileList = z.array(z.string().trim().min(1).max(2048)).min(1).max(100);
const identifier = z.string().trim().min(1).max(191);
const permissionList = z.array(z.enum(NATIVE_SUBUSER_PERMISSIONS)).max(50);

const scheduleFields = {
  name: z.string().trim().min(1).max(100),
  minute: z.string().trim().min(1).max(2048),
  hour: z.string().trim().min(1).max(2048),
  day_of_week: z.string().trim().min(1).max(2048),
  day_of_month: z.string().trim().min(1).max(2048).nullable().optional(),
  month: z.string().trim().min(1).max(2048).nullable().optional(),
  enabled: z.boolean().optional(),
  only_when_online: z.boolean().optional(),
};

const taskFields = {
  action: z.enum(['command', 'power', 'backup']),
  payload: z.string().max(2048).nullable().optional(),
  time_offset: z.number().int().min(0).max(900),
  continue_on_failure: z.boolean().optional(),
  sequence_id: z.number().int().min(1).optional(),
};

const bodySchemas: Record<string, z.ZodTypeAny> = {
  power: z.object({ signal: z.enum(['start', 'stop', 'restart']) }),
  'power-kill': z.object({ confirmation: CONFIRMATION }),
  'console-command': z.object({ command: z.string().min(1).max(500) }),
  'files-write': z.object({ file: singleName, contents: z.string().max(1_048_576) }),
  'files-delete': z.object({ root: rootPath.optional(), files: fileList, confirmation: CONFIRMATION }),
  'files-rename': z.object({ root: rootPath.optional(), from: singleName, to: singleName }),
  'files-move': z.object({ root: rootPath.optional(), files: fileList, destination: singleName }),
  'files-mkdir': z.object({ root: rootPath.optional(), name: z.string().trim().min(1).max(255) }),
  'files-compress': z.object({ root: rootPath.optional(), files: fileList }),
  'files-extract': z.object({ root: rootPath.optional(), file: singleName }),
  'files-permissions': z.object({ root: rootPath.optional(), file: singleName, mode: z.string().regex(/^[0-7]{3,4}$/, 'Use three or four octal digits, for example 0644.') }),
  'files-copy': z.object({ file: singleName }),
  'files-download': z.object({ root: rootPath.optional(), files: fileList }),
  'databases-create': z.object({
    database: z.string().trim().regex(/^[A-Za-z0-9_-]{1,48}$/, 'Use letters, numbers, hyphens or underscores (up to 48 characters).'),
    remote: z.string().trim().max(191).nullable().optional(),
  }),
  'databases-rotate': z.object({ id: identifier, confirmation: CONFIRMATION }),
  'databases-delete': z.object({ id: identifier, confirmation: CONFIRMATION }),
  'schedules-create': z.object({ ...scheduleFields }),
  'schedules-update': z.object({ id: z.number().int().min(1), ...scheduleFields }),
  'schedules-delete': z.object({ id: z.number().int().min(1), confirmation: CONFIRMATION }),
  'schedules-execute': z.object({ id: z.number().int().min(1) }),
  'schedule-task-create': z.object({ id: z.number().int().min(1), ...taskFields }),
  'schedule-task-update': z.object({ schedule: z.number().int().min(1), task: z.number().int().min(1), ...taskFields }),
  'schedule-task-delete': z.object({ schedule: z.number().int().min(1), task: z.number().int().min(1), confirmation: CONFIRMATION }),
  'users-create': z.object({ email: z.string().trim().email().max(191), permissions: permissionList }),
  'users-update': z.object({ uuid: identifier, permissions: permissionList }),
  'users-delete': z.object({ uuid: identifier, confirmation: CONFIRMATION }),
  'backups-create': z.object({ name: z.string().trim().max(191).nullable().optional(), ignored_files: z.string().max(10_000).nullable().optional() }),
  'backups-lock': z.object({ uuid: identifier }),
  'backups-delete': z.object({ uuid: identifier, confirmation: CONFIRMATION }),
  'backups-download': z.object({ uuid: identifier }),
  'backups-restore': z.object({ uuid: identifier, truncate: z.boolean().optional(), confirmation: CONFIRMATION }),
  'network-update': z.object({ id: z.number().int().min(1), notes: z.string().trim().max(191).nullable().optional() }),
  'network-primary': z.object({ id: z.number().int().min(1) }),
  'network-delete': z.object({ id: z.number().int().min(1), confirmation: CONFIRMATION }),
  'startup-variable': z.object({ key: z.string().trim().min(1).max(191), value: z.string().max(10_000).nullable() }),
  'startup-image': z.object({ image: z.string().trim().min(1).max(191) }),
  'software-change': z.object({
    group_id: z.number().int().min(1),
    egg_id: z.number().int().min(1),
    expected_egg_id: z.number().int().min(1),
    request_id: z.string().trim().min(8).max(100),
    keep_variables: z.boolean(),
    reinstall: z.boolean(),
    confirmation: CONFIRMATION,
  }),
  'settings-rename': z.object({ name: z.string().trim().min(1).max(120), description: z.string().max(10_000).nullable().optional() }),
  'settings-reinstall': z.object({ confirmation: CONFIRMATION }),
};

/** Methods with no request body. */
export const NO_BODY_OPERATIONS = new Set(['network-create', 'files-list', 'files-read', 'files-upload', 'get-service', 'resources', 'console-logs', 'console-websocket', 'databases-list', 'schedules-list', 'users-list', 'users-permissions', 'backups-list', 'network-list', 'startup-read', 'software-list', 'activity-list']);

export function validateOperationBody(key: string, method: string, raw: unknown): { ok: true; data: Record<string, unknown> } | { ok: false; message: string } {
  const schema = bodySchemas[key];
  if (!schema) {
    if (method === 'GET' || NO_BODY_OPERATIONS.has(key)) return { ok: true, data: {} };
    return { ok: false, message: 'This operation does not accept a body.' };
  }
  const parsed = schema.safeParse(raw ?? {});
  if (!parsed.success) {
    const issue = parsed.error.issues[0];
    return { ok: false, message: issue?.message ?? 'Check the values and try again.' };
  }
  return { ok: true, data: parsed.data as Record<string, unknown> };
}

const FILE_QUERY_KEYS: Record<string, 'path' | 'file'> = {
  'files-list': 'path',
  'files-read': 'file',
  'files-upload': 'path',
};

const PAGED_KEYS = new Set(['backups-list', 'activity-list']);

/** Validates and returns the upstream query string for a GET operation. */
export function validateOperationQuery(key: string, url: URL): { ok: true; query: Record<string, string | number> } | { ok: false; message: string } {
  const query: Record<string, string | number> = {};
  const fileKey = FILE_QUERY_KEYS[key];
  if (fileKey) {
    const value = url.searchParams.get(fileKey);
    if (!value || value.length > 2048) return { ok: false, message: fileKey === 'path' ? 'Enter a valid folder path.' : 'Choose a valid file path.' };
    query[fileKey] = value;
  }
  if (PAGED_KEYS.has(key)) {
    const pageRaw = url.searchParams.get('page');
    if (pageRaw !== null) {
      const page = Number(pageRaw);
      if (!Number.isInteger(page) || page < 1 || page > 10_000) return { ok: false, message: 'Page must be a whole number from 1 to 10000.' };
      query.page = page;
    }
  }
  const perPageRaw = url.searchParams.get('per_page');
  if (perPageRaw !== null) {
    const perPage = Number(perPageRaw);
    if (!Number.isInteger(perPage) || perPage < 1 || perPage > 100) return { ok: false, message: 'per_page must be a whole number from 1 to 100.' };
    query.per_page = perPage;
  }
  return { ok: true, query };
}

/* ------------------------- Swappy admin actions -------------------------- */

export const assignServiceSchema = z.object({
  serviceId: z.number().int().min(1).max(2_147_483_647),
  customerEmail: z.string().trim().email().max(254).optional(),
  userId: z.string().trim().min(1).max(100).optional(),
  displayName: z.string().trim().min(1).max(120).optional(),
}).refine((value) => Boolean(value.customerEmail || value.userId), { message: 'Choose a customer.' });

export const balanceAdjustSchema = z.object({
  userId: z.string().trim().min(1).max(100),
  amountUsd: z.number().finite().min(-100_000).max(100_000).refine((value) => Math.round(value * 100) !== 0, 'Amount cannot be zero.'),
  reason: z.string().trim().min(3, 'Enter a reason with at least 3 characters.').max(200),
  idempotencyKey: z.string().trim().regex(/^[A-Za-z0-9_-]{8,80}$/, 'idempotencyKey must be 8 to 80 letters, numbers, hyphens or underscores.'),
});

export const orderRequestCreateSchema = z.object({
  serviceName: z.string().trim().min(2).max(120),
  note: z.string().trim().max(500).optional().nullable(),
});

export const decisionSchema = z.object({ note: z.string().trim().max(300).optional().nullable() });

export const customerStatusSchema = z.object({
  userId: z.string().trim().min(1).max(100),
  action: z.enum(['suspend', 'unsuspend']),
  reason: z.string().trim().max(200).optional().nullable(),
});

export const assignmentActionSchema = z.object({
  action: z.enum(['pause', 'resume', 'remove']),
  reason: z.string().trim().max(200).optional().nullable(),
});
