import 'server-only';
import type { BillingCycle, HostingService, PterodactylPanel, Prisma } from '@prisma/client';
import { prisma } from '../prisma';
import { decryptSecret, randomBase64Url } from '../crypto';
import { logApi } from '../http';
import { addCycleDuration } from '../format';
import { BILLING_CYCLES } from '../constants';
import { withCircuitBreaker } from '../resilience';
import { normaliseSafeBaseUrl } from '../ssrf';

export class PterodactylError extends Error {
  status: number | null;
  constructor(message: string, status: number | null = null) {
    super(message);
    this.name = 'PterodactylError';
    this.status = status;
  }
}

export type PanelLocation = { id: number; short: string; long: string };
export type PanelAllocation = { id: number; ip: string; port: number; assigned: boolean; alias?: string | null };
export type PanelNode = { id: number; name: string; fqdn: string; location_id: number | null; allocations: PanelAllocation[] };
export type PanelEgg = {
  id: number;
  name: string;
  nest_id: number;
  nest_name?: string;
  docker_image: string;
  startup: string;
  variables: { env_variable: string; name: string; default_value: string; user_editable?: boolean }[];
};

export type PterodactylServiceWithRelations = Prisma.HostingServiceGetPayload<{
  include: { product: true; user: true; order: true; pterodactylPanel: true; pterodactylMapping: true };
}>;

type RequestKind = 'application' | 'client';

function panelKey(panel: PterodactylPanel, kind: RequestKind): string {
  const encrypted = kind === 'application' ? panel.applicationKeyEncrypted : panel.clientKeyEncrypted;
  if (!encrypted) {
    throw new PterodactylError(
      kind === 'application'
        ? 'This Pterodactyl panel has no Application API key configured.'
        : 'No Client API key is configured for this panel. Add one in Admin → Pterodactyl Panels to enable power, console and live metrics.'
    );
  }
  try {
    return decryptSecret(encrypted);
  } catch {
    throw new PterodactylError('The stored Pterodactyl API key could not be decrypted. Re-save the panel credentials.');
  }
}

function normaliseBaseUrl(url: string): string {
  try {
    return normaliseSafeBaseUrl(url, 'Pterodactyl panel URL');
  } catch (error) {
    throw new PterodactylError(error instanceof Error ? error.message : 'Invalid Pterodactyl panel URL.', 400);
  }
}

function extractError(body: unknown, fallback: string): string {
  const b = body as { errors?: { detail?: string; code?: string }[]; message?: string; error?: string } | null;
  if (b?.errors?.length) return b.errors.map((e) => e.detail || e.code || 'Request failed').join('; ');
  return b?.message || b?.error || fallback;
}

async function ptFetch<T>(
  panel: PterodactylPanel,
  kind: RequestKind,
  method: string,
  path: string,
  body?: unknown,
  timeoutMs = 15000
): Promise<T> {
  return withCircuitBreaker(`provider:pterodactyl:${panel.id}`, () => ptFetchInner<T>(panel, kind, method, path, body, timeoutMs), {
    failureThreshold: 4,
    cooldownMs: 30_000,
  });
}

async function ptFetchInner<T>(
  panel: PterodactylPanel,
  kind: RequestKind,
  method: string,
  path: string,
  body?: unknown,
  timeoutMs = 15000
): Promise<T> {
  const key = panelKey(panel, kind);
  const started = Date.now();
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    const response = await fetch(`${normaliseBaseUrl(panel.baseUrl)}/api/${kind}${path}`, {
      method,
      headers: {
        Authorization: `Bearer ${key}`,
        Accept: 'application/json',
        'Content-Type': 'application/json',
      },
      body: body === undefined ? undefined : JSON.stringify(body),
      signal: controller.signal,
      cache: 'no-store',
    });
    const text = await response.text();
    let parsed: unknown = null;
    try {
      parsed = text ? JSON.parse(text) : null;
    } catch {
      parsed = null;
    }
    await logApi({
      source: `pterodactyl:${kind}`,
      method,
      path: `${normaliseBaseUrl(panel.baseUrl)}/api/${kind}${path.split('?')[0]}`,
      statusCode: response.status,
      ok: response.ok,
      durationMs: Date.now() - started,
      reference: panel.id,
      error: response.ok ? null : extractError(parsed, `HTTP ${response.status}`),
    });
    if (!response.ok) {
      throw new PterodactylError(extractError(parsed, `Pterodactyl returned HTTP ${response.status}`), response.status);
    }
    return parsed as T;
  } catch (error) {
    if (error instanceof PterodactylError) throw error;
    const message =
      error instanceof Error && error.name === 'AbortError'
        ? 'Pterodactyl did not respond in time.'
        : 'Could not reach the Pterodactyl panel. Check the panel URL and network.';
    await logApi({
      source: `pterodactyl:${kind}`,
      method,
      path: `${normaliseBaseUrl(panel.baseUrl)}/api/${kind}${path.split('?')[0]}`,
      ok: false,
      durationMs: Date.now() - started,
      reference: panel.id,
      error: message,
    });
    throw new PterodactylError(message, null);
  } finally {
    clearTimeout(timer);
  }
}

type ListResponse<T> = { data: { attributes: T }[]; meta?: { pagination?: { total_pages?: number } } };

async function listApp<T>(panel: PterodactylPanel, path: string, maxPages = 20): Promise<T[]> {
  const items: T[] = [];
  let page = 1;
  for (;;) {
    const separator = path.includes('?') ? '&' : '?';
    const response = await ptFetch<ListResponse<T>>(panel, 'application', 'GET', `${path}${separator}page=${page}&per_page=100`);
    if (!response?.data) break;
    for (const row of response.data) items.push(row.attributes);
    const totalPages = response.meta?.pagination?.total_pages ?? 1;
    if (page >= totalPages || page >= maxPages) break;
    page += 1;
  }
  return items;
}

/** Tests both keys. Client key is optional; the panel is usable for provisioning with only the Application key. */
export async function testPanelConnection(panelId: string): Promise<{
  ok: boolean;
  application: boolean;
  client: boolean;
  message: string;
  clientMessage?: string;
}> {
  const panel = await prisma.pterodactylPanel.findUnique({ where: { id: panelId } });
  if (!panel) throw new PterodactylError('Panel not found.', 404);
  let application = false;
  let client = false;
  let message = '';
  let clientMessage: string | undefined;
  try {
    await ptFetch(panel, 'application', 'GET', '/servers?per_page=1');
    application = true;
    message = 'Application API connection is healthy.';
  } catch (error) {
    message = error instanceof Error ? error.message : 'Application API check failed.';
  }
  if (panel.clientKeyEncrypted) {
    try {
      await ptFetch(panel, 'client', 'GET', '');
      client = true;
      clientMessage = 'Client API key is valid.';
    } catch (error) {
      clientMessage = error instanceof Error ? error.message : 'Client API check failed.';
    }
  } else {
    clientMessage = 'No Client API key saved. Power, console and metrics stay disabled.';
  }
  const ok = application;
  await prisma.pterodactylPanel.update({
    where: { id: panel.id },
    data: {
      lastTestedAt: new Date(),
      lastStatus: ok ? (client ? 'HEALTHY' : 'APP_ONLY') : 'FAILED',
      lastError: ok ? null : message,
    },
  });
  await logApi({
    source: 'pterodactyl:admin',
    method: 'TEST',
    path: panel.baseUrl,
    ok,
    reference: panel.id,
    error: ok ? null : message,
  });
  return { ok, application, client, message, clientMessage };
}

type RawEgg = {
  id: number;
  name: string;
  nest_id?: number;
  docker_image?: string;
  startup?: string;
  relationships?: { variables?: { data?: { attributes: { env_variable: string; name: string; default_value: string | null; user_editable?: boolean } }[] } };
  variables?: { env_variable: string; name: string; default_value: string | null; user_editable?: boolean }[];
};

function normaliseEgg(raw: RawEgg, nestId: number, nestName?: string): PanelEgg {
  const vars = raw.relationships?.variables?.data?.map((v) => v.attributes) ?? raw.variables ?? [];
  return {
    id: raw.id,
    name: raw.name,
    nest_id: raw.nest_id ?? nestId,
    nest_name: nestName,
    docker_image: raw.docker_image ?? '',
    startup: raw.startup ?? '',
    variables: vars.map((v) => ({
      env_variable: v.env_variable,
      name: v.name,
      default_value: v.default_value ?? '',
      user_editable: v.user_editable,
    })),
  };
}

/** Synchronises locations, nodes, allocations, nests and eggs from the panel into the database. */
export async function syncPanel(panelId: string): Promise<{
  locations: number;
  nodes: number;
  allocations: number;
  eggs: number;
}> {
  const panel = await prisma.pterodactylPanel.findUnique({ where: { id: panelId } });
  if (!panel) throw new PterodactylError('Panel not found.', 404);
  try {
    const [rawLocations, rawNodes, rawNests] = await Promise.all([
      listApp<{ id: number; short: string; long: string }>(panel, '/locations'),
      listApp<{ id: number; name: string; fqdn: string; location_id: number | null }>(panel, '/nodes'),
      listApp<{ id: number; name: string; description?: string; relationships?: { eggs?: { data?: { attributes: RawEgg }[] } } }>(
        panel,
        '/nests?include=eggs'
      ),
    ]);

    const nodes: PanelNode[] = [];
    let allocationCount = 0;
    for (const node of rawNodes) {
      const rawAllocations = await listApp<{ id: number; ip: string; port: number; assigned: boolean; alias?: string | null }>(
        panel,
        `/nodes/${node.id}/allocations`
      );
      const allocations = rawAllocations.map((a) => ({
        id: a.id,
        ip: a.ip,
        port: a.port,
        assigned: Boolean(a.assigned),
        alias: a.alias ?? null,
      }));
      allocationCount += allocations.length;
      nodes.push({ id: node.id, name: node.name, fqdn: node.fqdn, location_id: node.location_id ?? null, allocations });
    }

    const nests: { id: number; name: string; description: string; eggs: PanelEgg[] }[] = [];
    const allEggs: PanelEgg[] = [];
    for (const nest of rawNests) {
      let rawEggs = nest.relationships?.eggs?.data?.map((e) => e.attributes) ?? [];
      if (!rawEggs.length) {
        rawEggs = await listApp<RawEgg>(panel, `/nests/${nest.id}/eggs`);
      }
      const eggs = rawEggs.map((e) => normaliseEgg(e, nest.id, nest.name));
      allEggs.push(...eggs);
      nests.push({ id: nest.id, name: nest.name, description: nest.description ?? '', eggs });
    }

    const locations: PanelLocation[] = rawLocations.map((l) => ({ id: l.id, short: l.short, long: l.long }));

    await prisma.pterodactylPanel.update({
      where: { id: panel.id },
      data: {
        locationsJson: locations as unknown as object,
        nodesJson: nodes as unknown as object,
        nestsJson: nests as unknown as object,
        eggsJson: allEggs as unknown as object,
        syncedAt: new Date(),
        lastStatus: 'SYNCED',
        lastError: null,
      },
    });
    await logApi({
      source: 'pterodactyl:admin',
      method: 'SYNC',
      path: panel.baseUrl,
      ok: true,
      reference: panel.id,
    });
    return { locations: locations.length, nodes: nodes.length, allocations: allocationCount, eggs: allEggs.length };
  } catch (error) {
    const message = error instanceof Error ? error.message : 'Panel sync failed';
    await prisma.pterodactylPanel.update({
      where: { id: panel.id },
      data: { lastStatus: 'SYNC_FAILED', lastError: message },
    });
    throw error;
  }
}

async function ensurePanelUser(panel: PterodactylPanel, email: string, name: string): Promise<number> {
  const existing = await ptFetch<ListResponse<{ id: number; email: string }>>(
    panel,
    'application',
    'GET',
    `/users?filter[email]=${encodeURIComponent(email)}`
  );
  const match = existing?.data?.find((u) => u.attributes.email.toLowerCase() === email.toLowerCase());
  if (match) return match.attributes.id;

  const parts = name.trim().split(/\s+/);
  const firstName = (parts[0] || 'Server').slice(0, 40);
  const lastName = (parts.slice(1).join(' ') || 'Owner').slice(0, 40);
  const baseUsername = email
    .split('@')[0]
    .toLowerCase()
    .replace(/[^a-z0-9._-]/g, '')
    .slice(0, 20) || 'user';
  const username = `${baseUsername}${Math.floor(1000 + Math.random() * 9000)}`.slice(0, 30);
  // Generated once and never shown or stored: the customer manages servers through Swappy.
  const password = `${randomBase64Url(12)}aA1!`;
  const created = await ptFetch<{ attributes: { id: number } }>(panel, 'application', 'POST', '/users', {
    email,
    username,
    first_name: firstName,
    last_name: lastName,
    password,
  });
  const id = created?.attributes?.id;
  if (!id) throw new PterodactylError('Pterodactyl did not return the new user id.');
  return id;
}

type CreatedServer = {
  attributes: {
    id: number;
    identifier: string;
    uuid: string;
    name: string;
    user: number;
    allocation: number;
  };
};

async function findExistingExternalServer(panel: PterodactylPanel, externalId: string): Promise<CreatedServer | null> {
  try {
    const found = await ptFetch<CreatedServer>(panel, 'application', 'GET', `/servers/external/${encodeURIComponent(externalId)}`);
    return found?.attributes ? found : null;
  } catch (error) {
    if (error instanceof PterodactylError && error.status === 404) return null;
    throw error;
  }
}

/**
 * Creates the customer and server through the Application API.
 * Idempotent: an existing mapping is reused, and external_id = service.id prevents duplicates after a partial failure.
 */
export async function provisionPterodactylService(serviceId: string): Promise<HostingService> {
  const service = await prisma.hostingService.findUnique({
    where: { id: serviceId },
    include: { product: true, user: true, order: true, pterodactylPanel: true, pterodactylMapping: true },
  });
  if (!service) throw new PterodactylError('Service not found.', 404);
  if (service.status === 'ACTIVE' && service.externalId && service.pterodactylMapping) return service;

  const panel = service.pterodactylPanel;
  const product = service.product;
  if (!panel) throw new PterodactylError('This service has no Pterodactyl panel assigned.', 400);
  if (!panel.isActive) throw new PterodactylError(`Pterodactyl panel "${panel.name}" is disabled.`, 400);
  if (!product) throw new PterodactylError('The product for this service no longer exists.', 400);
  if (!product.eggId || product.pterodactylLocationId === null || product.pterodactylLocationId === undefined) {
    throw new PterodactylError('The product is not fully configured. Set a Pterodactyl egg and location in Admin → Products.', 400);
  }

  const eggs = (panel.eggsJson as unknown as PanelEgg[]) ?? [];
  const egg = eggs.find((e) => e.id === product.eggId);
  if (!egg) {
    throw new PterodactylError(`Egg #${product.eggId} does not exist on panel "${panel.name}". Sync the panel and update the product.`, 400);
  }
  const nodes = (panel.nodesJson as unknown as PanelNode[]) ?? [];
  const locations = (panel.locationsJson as unknown as PanelLocation[]) ?? [];
  const locationLabel = locations.find((l) => l.id === product.pterodactylLocationId)?.long ?? service.location ?? 'Panel location';

  const allocation = nodes
    .filter((n) => n.location_id === product.pterodactylLocationId)
    .flatMap((n) => n.allocations)
    .find((a) => !a.assigned);
  if (!allocation) {
    throw new PterodactylError(
      `No free allocation exists in ${locationLabel}. Add allocations in Pterodactyl and run Sync.`,
      400
    );
  }

  const customerEmail = service.order?.customerEmail || service.customerEmail || service.user.email;
  const customerName = service.order?.customerName || service.user.name;
  const existing = await findExistingExternalServer(panel, service.id);
  const externalUserId = existing?.attributes.user ?? (await ensurePanelUser(panel, customerEmail, customerName));

  let created: CreatedServer;
  if (existing) {
    created = existing;
  } else {
    const environment: Record<string, string> = {};
    for (const variable of egg.variables) environment[variable.env_variable] = variable.default_value ?? '';
    const configuration = (service.configuration ?? {}) as Record<string, unknown>;
    if (typeof configuration.gameVersion === 'string' && 'MINECRAFT_VERSION' in environment) {
      environment.MINECRAFT_VERSION = configuration.gameVersion;
    }
    const payload = {
      name: service.name,
      user: externalUserId,
      external_id: service.id,
      egg: egg.id,
      docker_image: egg.docker_image || undefined,
      startup: egg.startup || undefined,
      environment,
      limits: {
        memory: Math.max(128, service.memoryMb),
        swap: 0,
        disk: Math.max(256, service.diskMb),
        io: 500,
        cpu: Math.max(0, Math.round(Number(service.cpuCores) * 100)),
        oom_disabled: false,
      },
      feature_limits: {
        databases: 0,
        allocations: Array.isArray((service.configuration as { addonNames?: string[] })?.addonNames) &&
          (service.configuration as { addonNames?: string[] }).addonNames?.includes('Extra port allocation')
          ? 2
          : 1,
        backups: Array.isArray((service.configuration as { addonNames?: string[] })?.addonNames) &&
          (service.configuration as { addonNames?: string[] }).addonNames?.includes('Daily backups')
          ? 5
          : 2,
      },
      allocation: { default: allocation.id },
      deploy: { locations: [product.pterodactylLocationId], dedicated_ip: false, port_range: [] },
    };
    try {
      created = await ptFetch<CreatedServer>(panel, 'application', 'POST', '/servers', payload, 30000);
    } catch (error) {
      // Some panel builds do not accept external_id on create. Retry once without it.
      if (error instanceof PterodactylError && error.status === 422 && /external_id/i.test(error.message)) {
        const { external_id: _omit, ...fallback } = payload;
        created = await ptFetch<CreatedServer>(panel, 'application', 'POST', '/servers', fallback, 30000);
      } else {
        throw error;
      }
    }
  }
  const attrs = created?.attributes;
  if (!attrs?.id || !attrs.identifier) throw new PterodactylError('Pterodactyl did not return the created server identifiers.');

  const cycle = (service.billingCycle in BILLING_CYCLES ? service.billingCycle : 'MONTHLY') as keyof typeof BILLING_CYCLES;
  const provisionedAt = new Date();
  const host = (() => {
    try {
      return new URL(panel.baseUrl).hostname;
    } catch {
      return null;
    }
  })();

  const [updated] = await prisma.$transaction([
    prisma.hostingService.update({
      where: { id: service.id },
      data: {
        status: 'ACTIVE',
        externalId: String(attrs.id),
        externalIdentifier: attrs.identifier,
        ipAddress: allocation.ip,
        hostname: host,
        location: locationLabel,
        pterodactylPanelId: panel.id,
        provisionedAt,
        nextDueAt: addCycleDuration(provisionedAt, cycle),
        lastSyncedAt: provisionedAt,
        suspendedAt: null,
        credentialsEncrypted: null,
      },
    }),
    prisma.pterodactylServerMapping.upsert({
      where: { serviceId: service.id },
      create: {
        serviceId: service.id,
        panelId: panel.id,
        pterodactylServerId: attrs.id,
        serverIdentifier: attrs.identifier,
        serverUuid: attrs.uuid ?? attrs.identifier,
        externalUserId: attrs.user ?? externalUserId,
        externalUserEmail: customerEmail,
        allocationId: attrs.allocation ?? allocation.id,
      },
      update: {
        panelId: panel.id,
        pterodactylServerId: attrs.id,
        serverIdentifier: attrs.identifier,
        serverUuid: attrs.uuid ?? attrs.identifier,
        externalUserId: attrs.user ?? externalUserId,
        externalUserEmail: customerEmail,
        allocationId: attrs.allocation ?? allocation.id,
      },
    }),
  ]);
  return updated;
}

async function loadService(serviceId: string): Promise<PterodactylServiceWithRelations> {
  const service = await prisma.hostingService.findUnique({
    where: { id: serviceId },
    include: { product: true, user: true, order: true, pterodactylPanel: true, pterodactylMapping: true },
  });
  if (!service) throw new PterodactylError('Service not found.', 404);
  if (!service.pterodactylPanel || !service.pterodactylMapping) {
    throw new PterodactylError('This service is not connected to a Pterodactyl server.', 400);
  }
  return service;
}

function clientPanel(service: PterodactylServiceWithRelations): PterodactylPanel {
  return service.pterodactylPanel as PterodactylPanel;
}

function serverIdentifier(service: PterodactylServiceWithRelations): string {
  return service.pterodactylMapping?.serverIdentifier ?? service.externalIdentifier ?? '';
}

export async function powerService(serviceId: string, signal: 'start' | 'stop' | 'restart' | 'kill') {
  const service = await loadService(serviceId);
  if (service.status === 'SUSPENDED') throw new PterodactylError('This server is suspended. Renew or contact support to unsuspend it.', 409);
  await ptFetch(clientPanel(service), 'client', 'POST', `/servers/${encodeURIComponent(serverIdentifier(service))}/power`, { signal });
  return { signal };
}

export async function sendServiceCommand(serviceId: string, command: string) {
  const service = await loadService(serviceId);
  if (service.status === 'SUSPENDED') throw new PterodactylError('This server is suspended.', 409);
  const trimmed = command.trim();
  if (!trimmed || trimmed.length > 1000) throw new PterodactylError('Command must be between 1 and 1000 characters.', 400);
  await ptFetch(clientPanel(service), 'client', 'POST', `/servers/${encodeURIComponent(serverIdentifier(service))}/command`, { command: trimmed });
  return { command: trimmed };
}

export async function getServiceWebsocket(serviceId: string): Promise<{ token: string; socket: string }> {
  const service = await loadService(serviceId);
  if (service.status === 'SUSPENDED') throw new PterodactylError('This server is suspended.', 409);
  const response = await ptFetch<{ data: { token: string; socket: string } }>(
    clientPanel(service),
    'client',
    'GET',
    `/servers/${encodeURIComponent(serverIdentifier(service))}/websocket`
  );
  if (!response?.data?.token || !response?.data?.socket) throw new PterodactylError('Pterodactyl did not return console credentials.');
  return response.data;
}

export interface ServiceMetrics {
  state: string;
  cpuPercent: number;
  memoryBytes: number;
  memoryLimitBytes: number;
  memoryPercent: number;
  diskBytes: number;
  diskLimitBytes: number;
  diskPercent: number;
  networkRxBytes: number;
  networkTxBytes: number;
  uptimeMs: number;
  sampledAt: string;
}

/** Real provider metrics. Nothing is synthesised if the panel cannot be reached. */
export async function getServiceResources(serviceId: string): Promise<ServiceMetrics> {
  const service = await loadService(serviceId);
  const response = await ptFetch<{
    attributes: {
      current_state?: string;
      resources?: {
        memory_bytes?: number;
        cpu_absolute?: number;
        disk_bytes?: number;
        network_rx_bytes?: number;
        network_tx_bytes?: number;
        uptime?: number;
      };
    };
  }>(clientPanel(service), 'client', 'GET', `/servers/${encodeURIComponent(serverIdentifier(service))}/resources`);
  const attrs = response?.attributes;
  if (!attrs?.resources) throw new PterodactylError('Pterodactyl returned no resource data.');
  const r = attrs.resources;
  const memoryLimitBytes = Math.max(1, service.memoryMb) * 1024 * 1024;
  const diskLimitBytes = Math.max(1, service.diskMb) * 1024 * 1024;
  const metrics: ServiceMetrics = {
    state: attrs.current_state ?? 'unknown',
    cpuPercent: Number(r.cpu_absolute ?? 0),
    memoryBytes: Number(r.memory_bytes ?? 0),
    memoryLimitBytes,
    memoryPercent: Math.min(100, (Number(r.memory_bytes ?? 0) / memoryLimitBytes) * 100),
    diskBytes: Number(r.disk_bytes ?? 0),
    diskLimitBytes,
    diskPercent: Math.min(100, (Number(r.disk_bytes ?? 0) / diskLimitBytes) * 100),
    networkRxBytes: Number(r.network_rx_bytes ?? 0),
    networkTxBytes: Number(r.network_tx_bytes ?? 0),
    uptimeMs: Number(r.uptime ?? 0),
    sampledAt: new Date().toISOString(),
  };
  await prisma.hostingService.update({
    where: { id: service.id },
    data: { lastMetrics: metrics as unknown as object, lastSyncedAt: new Date() },
  });
  return metrics;
}

export async function getServiceActivity(serviceId: string): Promise<
  { id: string; event: string; description: string; timestamp: string; isApi: boolean }[]
> {
  const service = await loadService(serviceId);
  const response = await ptFetch<ListResponse<{ id: string; event: string; description: string; timestamp: string; is_api: boolean }>>(
    clientPanel(service),
    'client',
    'GET',
    `/servers/${encodeURIComponent(serverIdentifier(service))}/activity?per_page=25`
  );
  return (response?.data ?? []).map((row) => ({
    id: row.attributes.id,
    event: row.attributes.event,
    description: row.attributes.description,
    timestamp: row.attributes.timestamp,
    isApi: Boolean(row.attributes.is_api),
  }));
}

export async function reinstallService(serviceId: string, opts: { via: 'customer' | 'admin' } = { via: 'customer' }) {
  const service = await loadService(serviceId);
  if (opts.via === 'customer' && service.status === 'SUSPENDED') {
    throw new PterodactylError('This server is suspended.', 409);
  }
  // Application API supports authoritative reinstall; Client API also exists but the admin key is always present.
  await ptFetch(clientPanel(service), 'application', 'POST', `/servers/${service.externalId}/reinstall`);
  await prisma.hostingService.update({ where: { id: service.id }, data: { lastSyncedAt: new Date() } });
  return { ok: true };
}

export async function getServiceBackups(serviceId: string): Promise<
  { uuid: string; name: string; bytes: number; createdAt: string; isSuccessful: boolean }[]
> {
  const service = await loadService(serviceId);
  const response = await ptFetch<ListResponse<{ uuid: string; name: string; bytes: number; created_at: string; is_successful: boolean }>>(
    clientPanel(service),
    'client',
    'GET',
    `/servers/${encodeURIComponent(serverIdentifier(service))}/backups`
  );
  return (response?.data ?? []).map((row) => ({
    uuid: row.attributes.uuid,
    name: row.attributes.name,
    bytes: row.attributes.bytes,
    createdAt: row.attributes.created_at,
    isSuccessful: Boolean(row.attributes.is_successful),
  }));
}

export async function createServiceBackup(serviceId: string, name?: string) {
  const service = await loadService(serviceId);
  const body = name ? { name: name.slice(0, 100) } : {};
  const response = await ptFetch<{ attributes: { uuid: string; name: string } }>(
    clientPanel(service),
    'client',
    'POST',
    `/servers/${encodeURIComponent(serverIdentifier(service))}/backups`,
    body
  );
  return { uuid: response?.attributes?.uuid, name: response?.attributes?.name };
}

export async function deleteServiceBackup(serviceId: string, backupUuid: string) {
  const service = await loadService(serviceId);
  await ptFetch(clientPanel(service), 'client', 'DELETE', `/servers/${encodeURIComponent(serverIdentifier(service))}/backups/${encodeURIComponent(backupUuid)}`);
  return { ok: true };
}

export async function getServiceFiles(serviceId: string, directory = '/') {
  const service = await loadService(serviceId);
  const response = await ptFetch<ListResponse<{ name: string; size: number; is_file: boolean; is_symlink: boolean; modified_at: string; mode: string }>>(
    clientPanel(service),
    'client',
    'GET',
    `/servers/${encodeURIComponent(serverIdentifier(service))}/files/list?directory=${encodeURIComponent(directory)}`
  );
  return (response?.data ?? []).map((row) => ({
    name: row.attributes.name,
    size: row.attributes.size,
    isFile: row.attributes.is_file,
    isSymlink: row.attributes.is_symlink,
    modifiedAt: row.attributes.modified_at,
    mode: row.attributes.mode,
  }));
}

export async function getServiceStartup(serviceId: string) {
  const service = await loadService(serviceId);
  const response = await ptFetch<{
    data: { attributes: { name: string; env_variable: string; server_value: string; is_editable: boolean; description: string } }[];
    meta?: { startup_command?: string };
  }>(clientPanel(service), 'client', 'GET', `/servers/${encodeURIComponent(serverIdentifier(service))}/startup`);
  return {
    startupCommand: response?.meta?.startup_command ?? '',
    variables: (response?.data ?? []).map((row) => ({
      name: row.attributes.name,
      key: row.attributes.env_variable,
      value: row.attributes.server_value,
      editable: row.attributes.is_editable,
      description: row.attributes.description,
    })),
  };
}

export async function updateServiceStartupVariable(serviceId: string, key: string, value: string) {
  const service = await loadService(serviceId);
  if (!/^[A-Z0-9_]{1,80}$/.test(key)) throw new PterodactylError('Invalid variable key.', 400);
  await ptFetch(clientPanel(service), 'client', 'PUT', `/servers/${encodeURIComponent(serverIdentifier(service))}/startup/variable`, { key, value });
  return { ok: true };
}

export async function suspendHostingService(serviceId: string) {
  const service = await loadService(serviceId);
  await ptFetch(clientPanel(service), 'application', 'POST', `/servers/${service.externalId}/suspend`);
  return prisma.hostingService.update({ where: { id: service.id }, data: { status: 'SUSPENDED', suspendedAt: new Date() } });
}

export async function unsuspendHostingService(serviceId: string) {
  const service = await loadService(serviceId);
  await ptFetch(clientPanel(service), 'application', 'POST', `/servers/${service.externalId}/unsuspend`);
  return prisma.hostingService.update({ where: { id: service.id }, data: { status: 'ACTIVE', suspendedAt: null } });
}

export async function terminateHostingService(serviceId: string) {
  const service = await loadService(serviceId);
  try {
    await ptFetch(clientPanel(service), 'application', 'DELETE', `/servers/${service.externalId}`);
  } catch (error) {
    // 404 means the panel server is already gone; the local service can still be marked terminated.
    if (!(error instanceof PterodactylError && error.status === 404)) throw error;
  }
  return prisma.hostingService.update({
    where: { id: service.id },
    data: { status: 'TERMINATED', suspendedAt: null, cancellationRequestedAt: new Date() },
  });
}

export async function syncServiceFromPanel(serviceId: string): Promise<{ status: string; suspended: boolean; installing: boolean }> {
  const service = await loadService(serviceId);
  const response = await ptFetch<{ attributes: { status: string | null; is_suspended: boolean; is_installing: boolean } }>(
    clientPanel(service),
    'client',
    'GET',
    `/servers/${encodeURIComponent(serverIdentifier(service))}`
  );
  const attrs = response?.attributes;
  const state = attrs?.status ?? 'offline';
  if (attrs?.is_suspended && service.status !== 'SUSPENDED') {
    await prisma.hostingService.update({ where: { id: service.id }, data: { status: 'SUSPENDED', suspendedAt: new Date(), lastSyncedAt: new Date() } });
  } else if (attrs && !attrs.is_suspended && service.status === 'SUSPENDED') {
    await prisma.hostingService.update({ where: { id: service.id }, data: { status: 'ACTIVE', suspendedAt: null, lastSyncedAt: new Date() } });
  } else {
    await prisma.hostingService.update({ where: { id: service.id }, data: { lastSyncedAt: new Date() } });
  }
  return { status: state, suspended: Boolean(attrs?.is_suspended), installing: Boolean(attrs?.is_installing) };
}

/** Synchronises status of up to 100 mapped Pterodactyl services. Individual failures are isolated. */
export async function syncAllPterodactylServices(): Promise<{ checked: number; updated: number; errors: { serviceId: string; message: string }[] }> {
  const services = await prisma.hostingService.findMany({
    where: { status: { in: ['ACTIVE', 'SUSPENDED', 'EXPIRED'] }, pterodactylMapping: { isNot: null } },
    orderBy: { lastSyncedAt: 'asc' },
    take: 100,
    select: { id: true },
  });
  let updated = 0;
  const errors: { serviceId: string; message: string }[] = [];
  for (const service of services) {
    try {
      await syncServiceFromPanel(service.id);
      updated += 1;
    } catch (error) {
      errors.push({ serviceId: service.id, message: error instanceof Error ? error.message : 'Sync failed' });
    }
  }
  return { checked: services.length, updated, errors };
}
