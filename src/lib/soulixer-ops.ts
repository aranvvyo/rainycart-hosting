/**
 * Soulixer endpoint catalogue and authorization rules.
 * Pure module: used by the API route, the admin panel and the unit tests.
 * Only endpoints that exist in the Soulixer Reseller OpenAPI spec (v1.2.0) are listed.
 */

export type SoulixerMethod = 'GET' | 'POST' | 'PUT' | 'PATCH' | 'DELETE';

export interface SoulixerOperation {
  key: string;
  method: SoulixerMethod;
  /** Path segments after /services/{service}. Empty for the service details endpoint. */
  subpath: string[];
  /** Permission name from the Soulixer spec. */
  permission: string;
  /** Deleting or disruptive work. Needs a typed confirmation from the caller. */
  destructive: boolean;
  /** Admin-only by default. Customers cannot call it. */
  adminOnly: boolean;
  /** The request body must contain confirmation: "CONFIRM". */
  confirm: boolean;
  summary: string;
}

const op = (key: string, method: SoulixerMethod, subpath: string[], permission: string, summary: string, flags: { destructive?: boolean; adminOnly?: boolean; confirm?: boolean } = {}): SoulixerOperation => ({
  key,
  method,
  subpath,
  permission,
  summary,
  destructive: flags.destructive ?? false,
  adminOnly: flags.adminOnly ?? false,
  confirm: flags.confirm ?? (flags.destructive ?? false),
});

export const SERVICE_OPERATIONS: SoulixerOperation[] = [
  op('get-service', 'GET', [], 'services:read', 'Server details and limits'),
  op('resources', 'GET', ['resources'], 'services:read', 'Live power state and resource usage'),
  op('power', 'POST', ['power'], 'services:power', 'Start, stop or restart the server'),
  op('power-kill', 'POST', ['power', 'kill'], 'services:power, services:destructive', 'Force kill the server process', { destructive: true, adminOnly: true }),
  op('console-logs', 'GET', ['console', 'logs'], 'services:console', 'Read recent console output'),
  op('console-command', 'POST', ['console', 'command'], 'services:console', 'Send a console command'),
  op('console-websocket', 'GET', ['console', 'websocket'], 'services:console, services:power', 'Get short-lived live console socket credentials'),
  op('files-list', 'GET', ['files'], 'services:files:read', 'List files and folders'),
  op('files-read', 'GET', ['files', 'contents'], 'services:files:read', 'Read a text file'),
  op('files-write', 'PUT', ['files', 'contents'], 'services:files:write', 'Write a text file'),
  op('files-delete', 'POST', ['files', 'delete'], 'services:files:write', 'Delete files and folders', { destructive: true }),
  op('files-rename', 'POST', ['files', 'rename'], 'services:files:write', 'Rename a file or folder'),
  op('files-move', 'POST', ['files', 'move'], 'services:files:write', 'Move files and folders'),
  op('files-mkdir', 'POST', ['files', 'directory'], 'services:files:write', 'Create a folder'),
  op('files-compress', 'POST', ['files', 'compress'], 'services:files:write', 'Create an archive'),
  op('files-extract', 'POST', ['files', 'extract'], 'services:files:write', 'Extract an archive'),
  op('files-permissions', 'POST', ['files', 'permissions'], 'services:files:write', 'Change file permissions'),
  op('files-copy', 'POST', ['files', 'copy'], 'services:files:write', 'Duplicate a file'),
  op('files-download', 'POST', ['files', 'download'], 'services:files:read', 'Create a signed download URL'),
  op('files-upload', 'GET', ['files', 'upload'], 'services:files:write', 'Create a signed upload URL'),
  op('databases-list', 'GET', ['databases'], 'services:databases', 'List databases (passwords are stripped for customers)'),
  op('databases-create', 'POST', ['databases', 'create'], 'services:databases', 'Create a database'),
  op('databases-rotate', 'POST', ['databases', 'rotate'], 'services:databases', 'Rotate a database password', { destructive: true, adminOnly: true }),
  op('databases-delete', 'POST', ['databases', 'delete'], 'services:databases', 'Delete a database', { destructive: true, adminOnly: true }),
  op('schedules-list', 'GET', ['schedules'], 'services:management:read', 'List schedules and tasks'),
  op('schedules-create', 'POST', ['schedules', 'create'], 'services:schedules', 'Create a schedule'),
  op('schedules-update', 'POST', ['schedules', 'update'], 'services:schedules', 'Update a schedule'),
  op('schedules-delete', 'POST', ['schedules', 'delete'], 'services:schedules', 'Delete a schedule', { destructive: true }),
  op('schedules-execute', 'POST', ['schedules', 'execute'], 'services:schedules', 'Run a schedule now'),
  op('schedule-task-create', 'POST', ['schedules', 'tasks', 'create'], 'services:schedules', 'Add a schedule task'),
  op('schedule-task-update', 'POST', ['schedules', 'tasks', 'update'], 'services:schedules', 'Update a schedule task'),
  op('schedule-task-delete', 'POST', ['schedules', 'tasks', 'delete'], 'services:schedules', 'Delete a schedule task', { destructive: true }),
  op('users-list', 'GET', ['users'], 'services:users', 'List server subusers'),
  op('users-permissions', 'GET', ['users', 'permissions'], 'services:users', 'List supported subuser permissions'),
  op('users-create', 'POST', ['users', 'create'], 'services:users', 'Invite a server subuser'),
  op('users-update', 'POST', ['users', 'update'], 'services:users', 'Update subuser permissions'),
  op('users-delete', 'POST', ['users', 'delete'], 'services:users', 'Remove a server subuser', { destructive: true }),
  op('backups-list', 'GET', ['backups'], 'services:management:read', 'List backups'),
  op('backups-create', 'POST', ['backups', 'create'], 'services:backups', 'Create a backup'),
  op('backups-lock', 'POST', ['backups', 'lock'], 'services:backups', 'Toggle a backup lock'),
  op('backups-delete', 'POST', ['backups', 'delete'], 'services:backups', 'Delete a backup', { destructive: true }),
  op('backups-download', 'POST', ['backups', 'download'], 'services:backups', 'Get a signed backup download URL'),
  op('backups-restore', 'POST', ['backups', 'restore'], 'services:backups, services:destructive', 'Restore a backup', { destructive: true, adminOnly: true }),
  op('network-list', 'GET', ['network'], 'services:management:read', 'List network allocations'),
  op('network-create', 'POST', ['network', 'create'], 'services:network', 'Create a network allocation'),
  op('network-update', 'POST', ['network', 'update'], 'services:network', 'Update allocation notes'),
  op('network-primary', 'POST', ['network', 'primary'], 'services:network', 'Set the primary allocation'),
  op('network-delete', 'POST', ['network', 'delete'], 'services:network', 'Delete a network allocation', { destructive: true }),
  op('startup-read', 'GET', ['startup'], 'services:configuration:read', 'Read startup configuration'),
  op('startup-variable', 'PUT', ['startup', 'variable'], 'services:settings', 'Update a startup variable'),
  op('startup-image', 'PUT', ['startup', 'image'], 'services:settings', 'Change the Docker image'),
  op('software-list', 'GET', ['software'], 'services:management:read', 'List available egg groups'),
  op('software-change', 'POST', ['software', 'change'], 'services:settings', 'Change the server egg'),
  op('settings-rename', 'PATCH', ['settings'], 'services:settings', 'Rename the server'),
  op('settings-reinstall', 'POST', ['settings', 'reinstall'], 'services:settings, services:destructive', 'Reinstall the server', { destructive: true, adminOnly: true }),
  op('activity-list', 'GET', ['activity'], 'services:management:read', 'Read service activity'),
];

/** Non-service endpoints from the spec that are used only on the server by the admin panel. */
export const RESELLER_OPERATIONS = [
  { key: 'list-panels', method: 'GET', path: '/panels', permission: 'reseller:read', summary: 'List panels', use: 'admin' },
  { key: 'get-panel', method: 'GET', path: '/panels/{panel}', permission: 'reseller:read', summary: 'Get a panel', use: 'admin' },
  { key: 'list-services', method: 'GET', path: '/services', permission: 'reseller:read', summary: 'List purchased hosting services', use: 'admin' },
  { key: 'list-customers', method: 'GET', path: '/panels/{panel}/customers', permission: 'reseller:read', summary: 'List panel customers', use: 'excluded' },
  { key: 'create-customer', method: 'POST', path: '/panels/{panel}/customers', permission: 'customers:write', summary: 'Create a panel customer', use: 'excluded' },
  { key: 'list-assignments', method: 'GET', path: '/panels/{panel}/assignments', permission: 'reseller:read', summary: 'List panel assignments', use: 'excluded' },
  { key: 'create-assignment', method: 'POST', path: '/panels/{panel}/assignments', permission: 'assignments:write', summary: 'Assign a purchased service in a panel', use: 'excluded' },
  { key: 'remove-assignment', method: 'DELETE', path: '/panels/{panel}/assignments/{assignment}', permission: 'assignments:write', summary: 'Remove a panel assignment', use: 'excluded' },
] as const;

const OPERATION_INDEX = new Map<string, SoulixerOperation>();
for (const operation of SERVICE_OPERATIONS) {
  OPERATION_INDEX.set(`${operation.method} ${operation.subpath.join('/')}`, operation);
}

export function findServiceOperation(method: string, subpath: string[]): SoulixerOperation | null {
  return OPERATION_INDEX.get(`${method.toUpperCase()} ${subpath.join('/')}`) ?? null;
}

/* ----------------------------- Access control ---------------------------- */

export interface ServiceAssignmentRef {
  userId: string;
  status: string;
}

export interface AccessContext {
  userId: string;
  roleKey: string;
  isStaff: boolean;
  canManageCustomers: boolean;
  /** Assignment row for this service, if any. */
  assignment?: ServiceAssignmentRef | null;
}

export type AccessDecision =
  | { allowed: true; ownerOverride: boolean }
  | { allowed: false; status: 403 | 404; reason: string };

/** Super Admins are the owners. They can open any service, even when it is not assigned to them. */
export function isOwner(roleKey: string): boolean {
  return roleKey === 'SUPER_ADMIN';
}

/** Administrators who may run admin-only destructive actions and reveal database passwords. */
export function isSoulixerAdmin(context: Pick<AccessContext, 'roleKey' | 'isStaff' | 'canManageCustomers'>): boolean {
  if (context.roleKey === 'SUPER_ADMIN') return true;
  return context.isStaff && context.canManageCustomers;
}

export function canRevealPasswords(context: Pick<AccessContext, 'roleKey' | 'isStaff' | 'canManageCustomers'>): boolean {
  return isSoulixerAdmin(context);
}

/**
 * Decides whether the caller may run a service operation.
 * Rules, in order:
 * 1. The service must be assigned to the caller (active assignment), unless the caller is the owner (SUPER_ADMIN).
 * 2. A paused or revoked assignment blocks access.
 * 3. Admin-only operations also require an administrator role with customers.manage.
 */
export function checkServiceOperation(context: AccessContext, operation: SoulixerOperation): AccessDecision {
  const owner = isOwner(context.roleKey);
  const assignment = context.assignment ?? null;
  const assignedToCaller = Boolean(assignment && assignment.userId === context.userId && assignment.status === 'ACTIVE');

  if (!owner && !assignedToCaller) {
    if (assignment && assignment.userId === context.userId && assignment.status === 'PAUSED') {
      return { allowed: false, status: 403, reason: 'This service is paused by an administrator.' };
    }
    return { allowed: false, status: 404, reason: 'Service not found or not assigned to your account.' };
  }

  if (operation.adminOnly && !isSoulixerAdmin(context)) {
    return { allowed: false, status: 403, reason: 'This action is available only to administrators.' };
  }

  return { allowed: true, ownerOverride: owner && !assignedToCaller };
}

/** software/change with reinstall=true also needs admin rights. */
export function requiresAdminForPayload(operation: SoulixerOperation, payload: unknown): boolean {
  if (operation.key === 'software-change' && payload && typeof payload === 'object') {
    return Boolean((payload as { reinstall?: unknown }).reinstall);
  }
  return false;
}

/** Fields only the proxy understands. They are removed before the request goes to Soulixer. */
export function stripProxyFields(payload: Record<string, unknown>): Record<string, unknown> {
  const { confirmation: _confirmation, ...rest } = payload;
  return rest;
}

/* ------------------------ Supplier confidentiality ------------------------ */

/** Words that identify the upstream supplier or its panel software. Customers must never see them. */
const SUPPLIER_TERM = /soulixer|pterodactyl|reseller|rsl_/i;

/** Upstream fields that name the supplier's infrastructure. Removed from every customer response. */
const SUPPLIER_FIELDS = new Set(['node', 'panel', 'panel_id', 'domain', 'domain_status', 'reseller', 'customer_id', 'panel_customer_id']);

/** Customer-safe error text. Never names the supplier; the real cause is logged server-side. */
export function customerSafeError(status: number): string {
  if (status === 403) return 'You do not have permission to do that with this service.';
  if (status === 404) return 'This service could not be found.';
  if (status === 409) return 'The service state changed. Refresh the page and try again.';
  if (status === 422) return 'Check the values you entered and try again.';
  if (status === 429) return 'Too many requests. Wait a moment and try again.';
  return 'This service is temporarily unavailable. Try again shortly.';
}

/**
 * Recursively removes supplier-identifying keys and any string that names the supplier.
 * Used on every response to a customer. Staff responses are not scrubbed.
 */
export function scrubForCustomer<T>(value: T): T {
  if (Array.isArray(value)) return value.map((item) => scrubForCustomer(item)) as unknown as T;
  if (value && typeof value === 'object') {
    const out: Record<string, unknown> = {};
    for (const [key, inner] of Object.entries(value as Record<string, unknown>)) {
      if (SUPPLIER_FIELDS.has(key)) continue;
      out[key] = scrubForCustomer(inner);
    }
    return out as T;
  }
  if (typeof value === 'string' && SUPPLIER_TERM.test(value)) return '' as unknown as T;
  return value;
}

export function containsSupplierTerm(text: string): boolean {
  return SUPPLIER_TERM.test(text);
}

/** Rewrites supplier wording into neutral customer copy. Use for editable content that may predate the confidentiality rule. */
export function customerSafeCopy(text: string): string {
  return text
    .replace(/soulixer/gi, '')
    .replace(/pterodactyl/gi, 'game panel')
    .replace(/reseller/gi, 'partner')
    .replace(/rsl_/gi, '')
    .replace(/\s{2,}/g, ' ')
    .trim();
}
