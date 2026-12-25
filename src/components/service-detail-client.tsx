'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import {
  Activity,
  AlertCircle,
  ArrowDown,
  ArrowUp,
  CheckCircle2,
  Clock,
  Cpu,
  Database,
  Eye,
  EyeOff,
  FileText,
  FolderOpen,
  HardDrive,
  KeyRound,
  Loader2,
  MemoryStick,
  Network,
  Play,
  Power,
  RefreshCw,
  RotateCcw,
  Save,
  Server,
  Square,
  Terminal,
  Trash2,
  TriangleAlert,
  X,
  Zap,
} from 'lucide-react';
import {
  Area,
  AreaChart,
  CartesianGrid,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { CopyField, ReinstallButton } from '@/components/service-actions';
import { Badge, Button, EmptyState, Skeleton, StatusBadge } from '@/components/ui';
import { BILLING_CYCLES, type BillingCycleCode, type CurrencyCode } from '@/lib/constants';
import { formatDate, formatDateTime, formatMoney, mbToGb, relativeTime, roundMoney, titleCase } from '@/lib/format';
import { cn } from '@/lib/utils';

export interface ServiceDetailData {
  id: string;
  name: string;
  type: string;
  status: string;
  location: string | null;
  operatingSystem: string | null;
  ipAddress: string | null;
  hostname: string | null;
  cpuCores: number;
  memoryMb: number;
  diskMb: number;
  bandwidthTb: number;
  billingCycle: string;
  price: number;
  currency: string;
  nextDueAt: string | null;
  provisionedAt: string | null;
  createdAt: string;
  cancellationRequestedAt: string | null;
  orderNumber: string | null;
  invoiceNumber: string | null;
  hasExternal: boolean;
  hasMapping: boolean;
  hasClientKey: boolean;
  hasCredentials: boolean;
  connectionAddress: string | null;
  renewalUsd: number;
  renewalDisplay: string;
  panelName: string | null;
  isGame: boolean;
}

interface Metrics {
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

interface HistoryPoint {
  time: string;
  cpu: number;
  memory: number;
  rxKbps: number;
  txKbps: number;
}

async function api<T>(url: string, options?: RequestInit): Promise<T> {
  const response = await fetch(url, { cache: 'no-store', ...options });
  const body = await response.json().catch(() => null);
  if (!response.ok || !body?.ok) throw new Error(body?.error || 'The request failed.');
  return body.data as T;
}

function formatBytes(bytes: number): string {
  if (!Number.isFinite(bytes) || bytes <= 0) return '0 B';
  const units = ['B', 'KB', 'MB', 'GB', 'TB'];
  const index = Math.min(units.length - 1, Math.floor(Math.log(bytes) / Math.log(1024)));
  return `${(bytes / 1024 ** index).toFixed(index >= 3 ? 2 : 1)} ${units[index]}`;
}

function formatRate(bytesPerSecond: number): string {
  if (!Number.isFinite(bytesPerSecond) || bytesPerSecond <= 0) return '0 KB/s';
  if (bytesPerSecond >= 1024 * 1024) return `${(bytesPerSecond / 1024 / 1024).toFixed(2)} MB/s`;
  return `${(bytesPerSecond / 1024).toFixed(1)} KB/s`;
}

function formatUptime(ms: number): string {
  if (!Number.isFinite(ms) || ms <= 0) return '—';
  const seconds = Math.floor(ms / 1000);
  const days = Math.floor(seconds / 86400);
  const hours = Math.floor((seconds % 86400) / 3600);
  const minutes = Math.floor((seconds % 3600) / 60);
  if (days > 0) return `${days}d ${hours}h ${minutes}m`;
  if (hours > 0) return `${hours}h ${minutes}m`;
  return `${minutes}m ${seconds % 60}s`;
}

export function ServiceDetailClient({ data }: { data: ServiceDetailData }) {
  const live = data.hasExternal && data.hasClientKey;
  const [metrics, setMetrics] = useState<Metrics | null>(null);
  const [history, setHistory] = useState<HistoryPoint[]>([]);
  const [metricsError, setMetricsError] = useState<string | null>(null);
  const [metricsLoading, setMetricsLoading] = useState(live);
  const prevRef = useRef<Metrics | null>(null);

  const fetchMetrics = useCallback(async () => {
    try {
      const next = await api<Metrics>(`/api/services/${data.id}/metrics`);
      const prev = prevRef.current;
      let rxRate = 0;
      let txRate = 0;
      if (prev && next.sampledAt !== prev.sampledAt) {
        const dt = Math.max(0.5, (new Date(next.sampledAt).getTime() - new Date(prev.sampledAt).getTime()) / 1000);
        rxRate = Math.max(0, (next.networkRxBytes - prev.networkRxBytes) / dt);
        txRate = Math.max(0, (next.networkTxBytes - prev.networkTxBytes) / dt);
      }
      prevRef.current = next;
      setMetrics(next);
      setMetricsError(null);
      setHistory((points) => [
        ...points.slice(-35),
        {
          time: new Date(next.sampledAt).toLocaleTimeString('en-GB', { hour12: false }),
          cpu: Math.round(next.cpuPercent * 10) / 10,
          memory: Math.round(next.memoryPercent * 10) / 10,
          rxKbps: Math.round((rxRate / 1024) * 10) / 10,
          txKbps: Math.round((txRate / 1024) * 10) / 10,
        },
      ]);
    } catch (error) {
      setMetricsError(error instanceof Error ? error.message : 'Could not read server metrics.');
    } finally {
      setMetricsLoading(false);
    }
  }, [data.id]);

  useEffect(() => {
    if (!live) return;
    void fetchMetrics();
    const interval = window.setInterval(() => void fetchMetrics(), 5000);
    return () => window.clearInterval(interval);
  }, [live, fetchMetrics]);

  const gameReady = data.hasExternal && data.hasMapping;

  return (
    <div className="space-y-6">
      {/* Overview */}
      <section id="overview" className="grid scroll-mt-24 gap-5 xl:grid-cols-[1.15fr_0.85fr]">
        <div className="card-base p-5 sm:p-6">
          <div className="flex items-center justify-between gap-3">
            <h2 className="flex items-center gap-2 font-display text-base font-bold text-ink"><Server className="h-4 w-4 text-brand" /> Server information</h2>
            <Badge variant="outline">{BILLING_CYCLES[data.billingCycle as BillingCycleCode]?.label ?? data.billingCycle}</Badge>
          </div>
          <dl className="mt-5 grid gap-x-6 gap-y-4 text-sm sm:grid-cols-2">
            <Info label="Primary IPv4" value={data.ipAddress && ['ACTIVE', 'SUSPENDED'].includes(data.status) ? <CopyField value={data.ipAddress} label="IP address" /> : 'Assigned after setup'} />
            <Info label="Location" value={data.location ?? 'Pending assignment'} />
            <Info label={data.isGame ? 'Game / software' : 'Operating system'} value={data.operatingSystem ?? 'Pending assignment'} />
            <Info label="Connection address" value={data.connectionAddress ? <CopyField value={data.connectionAddress} label="connection address" /> : data.isGame ? 'Available after provisioning' : 'Not applicable'} />
            <Info label="CPU" value={`${data.cpuCores} vCPU`} />
            <Info label="Memory" value={`${mbToGb(data.memoryMb)} GB RAM`} />
            <Info label="Storage" value={`${mbToGb(data.diskMb)} GB NVMe`} />
            <Info label="Bandwidth" value={`${data.bandwidthTb} TB transfer`} />
            <Info label="Next renewal" value={data.nextDueAt ? formatDate(data.nextDueAt) : 'Starts after setup'} />
            <Info label="Renewal amount" value={`${data.renewalDisplay} / ${(BILLING_CYCLES[data.billingCycle as BillingCycleCode]?.label ?? data.billingCycle).toLowerCase()}`} />
            <Info label="Order" value={data.orderNumber ? <span className="font-mono text-xs">{data.orderNumber}</span> : '—'} />
            <Info label="Invoice" value={data.invoiceNumber ? <span className="font-mono text-xs">{data.invoiceNumber}</span> : '—'} />
            <Info label="Provisioned" value={data.provisionedAt ? formatDateTime(data.provisionedAt) : 'Not yet'} />
            <Info label="Created" value={formatDate(data.createdAt)} />
          </dl>
          {data.cancellationRequestedAt && (
            <div className="mt-5 flex items-start gap-2.5 rounded-xl border border-warning/30 bg-warning/10 px-4 py-3 text-xs leading-relaxed text-warning">
              <TriangleAlert className="mt-0.5 h-4 w-4 shrink-0" />
              <span>Cancellation was requested {relativeTime(data.cancellationRequestedAt)}. Our billing team has opened a ticket and will confirm the effective date. The service stays available until then.</span>
            </div>
          )}
        </div>

        <div className="space-y-5">
          {/* Credentials */}
          <CredentialsCard data={data} />

          {/* Power controls for Pterodactyl */}
          {gameReady && (
            <div className="card-base p-5 sm:p-6">
              <h2 className="flex items-center gap-2 font-display text-base font-bold text-ink"><Power className="h-4 w-4 text-brand" /> Server controls</h2>
              {data.hasClientKey ? (
                <>
                  <p className="mt-1.5 text-xs leading-relaxed text-muted">Power actions go to your Pterodactyl server through the Client API. {data.status === 'SUSPENDED' ? 'This server is suspended. Renew or contact support to restore control.' : ''}</p>
                  <PowerControls serviceId={data.id} disabled={data.status === 'SUSPENDED'} />
                  <div className="mt-3 flex flex-wrap items-center gap-2 border-t border-line pt-3">
                    <ReinstallButton serviceId={data.id} />
                    <span className="text-[11px] text-muted">Reinstall reruns the egg install script.</span>
                  </div>
                </>
              ) : (
                <div className="mt-3 rounded-xl border border-warning/30 bg-warning/10 px-4 py-3 text-xs leading-relaxed text-warning">
                  Power controls, console, live metrics and backups are disabled because this panel has no Client API key. An administrator can add one in Admin → Pterodactyl Panels. No simulated data is shown.
                </div>
              )}
            </div>
          )}

          {!gameReady && (
            <div className="card-base p-5 sm:p-6">
              <h2 className="flex items-center gap-2 font-display text-base font-bold text-ink"><Zap className="h-4 w-4 text-brand" /> Service controls</h2>
              <p className="mt-2 text-xs leading-relaxed text-muted">
                {data.isGame
                  ? 'This game server is not connected to a Pterodactyl panel yet. Power controls, console and live metrics become available after provisioning completes.'
                  : 'This service is managed by our infrastructure team. Live graphs, console access and power controls are not available through a provider API for this product.'}
              </p>
              <ul className="mt-3 space-y-2 text-xs text-muted">
                <li className="flex items-start gap-2"><CheckCircle2 className="mt-0.5 h-3.5 w-3.5 shrink-0 text-brand" /> Renew instantly from your wallet balance</li>
                <li className="flex items-start gap-2"><CheckCircle2 className="mt-0.5 h-3.5 w-3.5 shrink-0 text-brand" /> Request cancellation or an upgrade through support</li>
                <li className="flex items-start gap-2"><CheckCircle2 className="mt-0.5 h-3.5 w-3.5 shrink-0 text-brand" /> Stored credentials can be revealed securely once added by our team</li>
              </ul>
            </div>
          )}
        </div>
      </section>

      {/* Live metrics */}
      {gameReady && (
        <section id="metrics" className="scroll-mt-24">
          <div className="mb-4 flex flex-wrap items-end justify-between gap-3">
            <div>
              <h2 className="font-display text-lg font-bold tracking-tight text-ink">Live resource monitoring</h2>
              <p className="mt-1 text-xs text-muted">Real values from the Pterodactyl Client API, refreshed every 5 seconds while this page is open. Nothing is generated locally.</p>
            </div>
            {metrics && (
              <div className="flex items-center gap-2">
                <Badge variant={metrics.state === 'running' ? 'success' : 'neutral'}>{titleCase(metrics.state)}</Badge>
                {metricsLoading && <RefreshCw className="h-4 w-4 animate-spin text-brand" />}
              </div>
            )}
          </div>

          {!data.hasClientKey ? (
            <div className="card-base"><EmptyState icon={Activity} title="Monitoring needs a Client API key" description="Ask an administrator to add a Pterodactyl Client API key to this panel. The dashboard will never draw fake statistics in the meantime." /></div>
          ) : metricsError && !metrics ? (
            <div className="card-base p-5 sm:p-6">
              <div className="flex items-start gap-3 rounded-xl border border-warning/30 bg-warning/10 px-4 py-3.5 text-sm text-warning">
                <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
                <div className="flex-1">
                  <p className="font-bold">Live metrics are unavailable</p>
                  <p className="mt-1 text-xs leading-relaxed">{metricsError}</p>
                </div>
                <Button type="button" variant="secondary" size="sm" onClick={() => void fetchMetrics()}><RefreshCw className="h-3.5 w-3.5" /> Retry</Button>
              </div>
            </div>
          ) : metricsLoading && !metrics ? (
            <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
              {Array.from({ length: 4 }).map((_, index) => <Skeleton key={index} className="h-32 rounded-2xl" />)}
            </div>
          ) : metrics ? (
            <>
              {metricsError && (
                <div className="mb-4 flex items-center gap-2 rounded-xl border border-warning/30 bg-warning/10 px-4 py-2.5 text-xs text-warning">
                  <AlertCircle className="h-3.5 w-3.5" /> Latest refresh failed ({metricsError}). Showing the last successful reading from {formatDateTime(metrics.sampledAt)}.
                </div>
              )}
              <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
                <MetricGauge label="CPU usage" value={`${metrics.cpuPercent.toFixed(1)}%`} percent={Math.min(100, metrics.cpuPercent)} icon={<Cpu className="h-4 w-4" />} hint={`${data.cpuCores} vCPU allocated`} />
                <MetricGauge label="Memory usage" value={`${formatBytes(metrics.memoryBytes)}`} percent={metrics.memoryPercent} icon={<MemoryStick className="h-4 w-4" />} hint={`of ${formatBytes(metrics.memoryLimitBytes)} (${metrics.memoryPercent.toFixed(1)}%)`} />
                <MetricGauge label="Disk usage" value={`${formatBytes(metrics.diskBytes)}`} percent={metrics.diskPercent} icon={<HardDrive className="h-4 w-4" />} hint={`of ${formatBytes(metrics.diskLimitBytes)} (${metrics.diskPercent.toFixed(1)}%)`} />
                <div className="card-base p-5">
                  <div className="flex items-center justify-between">
                    <span className="flex h-9 w-9 items-center justify-center rounded-xl border border-line bg-elevated text-brand"><Activity className="h-4 w-4" /></span>
                    <Badge variant="outline">Live</Badge>
                  </div>
                  <p className="mt-3 text-[11px] font-bold uppercase tracking-wider text-muted">Uptime</p>
                  <p className="mt-0.5 font-display text-xl font-bold tracking-tight text-ink">{formatUptime(metrics.uptimeMs)}</p>
                  <div className="mt-2 flex flex-wrap items-center gap-x-3 gap-y-1 text-[11px] text-muted">
                    <span>In {formatBytes(metrics.networkRxBytes)}</span>
                    <span>Out {formatBytes(metrics.networkTxBytes)}</span>
                  </div>
                </div>
              </div>

              <div className="mt-4 grid gap-4 lg:grid-cols-2">
                <ChartCard title="CPU usage" subtitle="Last 3 minutes · percent" accent="#64E83D">
                  <ResponsiveContainer width="100%" height={220}>
                    <AreaChart data={history} margin={{ top: 8, right: 8, left: -18, bottom: 0 }}>
                      <defs>
                        <linearGradient id="cpuFill" x1="0" y1="0" x2="0" y2="1">
                          <stop offset="0%" stopColor="#64E83D" stopOpacity={0.35} />
                          <stop offset="100%" stopColor="#64E83D" stopOpacity={0.02} />
                        </linearGradient>
                      </defs>
                      <CartesianGrid stroke="rgb(var(--line))" strokeDasharray="3 5" vertical={false} />
                      <XAxis dataKey="time" tick={{ fontSize: 10, fill: 'rgb(var(--muted))' }} tickLine={false} axisLine={false} minTickGap={28} />
                      <YAxis domain={[0, 100]} tick={{ fontSize: 10, fill: 'rgb(var(--muted))' }} tickLine={false} axisLine={false} width={42} />
                      <Tooltip contentStyle={{ background: 'rgb(var(--card))', border: '1px solid rgb(var(--line))', borderRadius: 12, fontSize: 12, color: 'rgb(var(--ink))' }} formatter={(value) => [`${Number(value).toFixed(1)}%`, 'CPU']} />
                      <Area type="monotone" dataKey="cpu" stroke="#64E83D" strokeWidth={2.2} fill="url(#cpuFill)" isAnimationActive={false} />
                    </AreaChart>
                  </ResponsiveContainer>
                </ChartCard>
                <ChartCard title="Memory usage" subtitle="Percent of allocated memory" accent="#38BDF8">
                  <ResponsiveContainer width="100%" height={220}>
                    <AreaChart data={history} margin={{ top: 8, right: 8, left: -18, bottom: 0 }}>
                      <defs>
                        <linearGradient id="memFill" x1="0" y1="0" x2="0" y2="1">
                          <stop offset="0%" stopColor="#38BDF8" stopOpacity={0.32} />
                          <stop offset="100%" stopColor="#38BDF8" stopOpacity={0.02} />
                        </linearGradient>
                      </defs>
                      <CartesianGrid stroke="rgb(var(--line))" strokeDasharray="3 5" vertical={false} />
                      <XAxis dataKey="time" tick={{ fontSize: 10, fill: 'rgb(var(--muted))' }} tickLine={false} axisLine={false} minTickGap={28} />
                      <YAxis domain={[0, 100]} tick={{ fontSize: 10, fill: 'rgb(var(--muted))' }} tickLine={false} axisLine={false} width={42} />
                      <Tooltip contentStyle={{ background: 'rgb(var(--card))', border: '1px solid rgb(var(--line))', borderRadius: 12, fontSize: 12, color: 'rgb(var(--ink))' }} formatter={(value) => [`${Number(value).toFixed(1)}%`, 'Memory']} />
                      <Area type="monotone" dataKey="memory" stroke="#38BDF8" strokeWidth={2.2} fill="url(#memFill)" isAnimationActive={false} />
                    </AreaChart>
                  </ResponsiveContainer>
                </ChartCard>
                <ChartCard title="Network throughput" subtitle="Download and upload rate (KB/s)" accent="#F59E0B" className="lg:col-span-2">
                  <ResponsiveContainer width="100%" height={200}>
                    <AreaChart data={history} margin={{ top: 8, right: 8, left: -12, bottom: 0 }}>
                      <defs>
                        <linearGradient id="rxFill" x1="0" y1="0" x2="0" y2="1">
                          <stop offset="0%" stopColor="#F59E0B" stopOpacity={0.28} />
                          <stop offset="100%" stopColor="#F59E0B" stopOpacity={0.02} />
                        </linearGradient>
                      </defs>
                      <CartesianGrid stroke="rgb(var(--line))" strokeDasharray="3 5" vertical={false} />
                      <XAxis dataKey="time" tick={{ fontSize: 10, fill: 'rgb(var(--muted))' }} tickLine={false} axisLine={false} minTickGap={28} />
                      <YAxis tick={{ fontSize: 10, fill: 'rgb(var(--muted))' }} tickLine={false} axisLine={false} width={52} />
                      <Tooltip contentStyle={{ background: 'rgb(var(--card))', border: '1px solid rgb(var(--line))', borderRadius: 12, fontSize: 12, color: 'rgb(var(--ink))' }} formatter={(value, name) => [`${Number(value).toFixed(1)} KB/s`, name === 'rxKbps' ? 'Download' : 'Upload']} />
                      <Area type="monotone" dataKey="rxKbps" stroke="#F59E0B" strokeWidth={2} fill="url(#rxFill)" isAnimationActive={false} />
                      <Area type="monotone" dataKey="txKbps" stroke="#A78BFA" strokeWidth={2} fill="transparent" isAnimationActive={false} />
                    </AreaChart>
                  </ResponsiveContainer>
                </ChartCard>
              </div>
              <p className="mt-3 text-[11px] leading-relaxed text-muted">
                Latest successful provider sample: {formatDateTime(metrics.sampledAt)}. Network rates are computed from consecutive provider samples. Memory and disk totals are bytes reported by Pterodactyl.
              </p>
            </>
          ) : null}
        </section>
      )}

      {/* Console + activity */}
      {gameReady && data.hasClientKey && (
        <section id="console" className="grid scroll-mt-24 gap-5 xl:grid-cols-[1.15fr_0.85fr]">
          <ConsolePanel serviceId={data.id} disabled={data.status === 'SUSPENDED'} />
          <ActivityPanel serviceId={data.id} />
        </section>
      )}

      {/* Backups, startup, files */}
      {gameReady && data.hasClientKey && (
        <section className="grid gap-5 xl:grid-cols-2">
          <BackupsPanel serviceId={data.id} />
          <StartupPanel serviceId={data.id} />
          <div className="xl:col-span-2"><FilesPanel serviceId={data.id} /></div>
        </section>
      )}
    </div>
  );
}

function Info({ label, value }: { label: string; value: React.ReactNode }) {
  return (
    <div className="min-w-0">
      <dt className="text-[10px] font-bold uppercase tracking-wider text-muted">{label}</dt>
      <dd className="mt-1 break-words text-sm font-semibold text-ink">{value}</dd>
    </div>
  );
}

function ChartCard({ title, subtitle, accent, children, className }: { title: string; subtitle: string; accent: string; children: React.ReactNode; className?: string }) {
  return (
    <div className={cn('card-base p-5', className)}>
      <div className="mb-3 flex items-center justify-between gap-3">
        <div>
          <h3 className="text-sm font-bold text-ink">{title}</h3>
          <p className="mt-0.5 text-[11px] text-muted">{subtitle}</p>
        </div>
        <span className="h-2 w-2 rounded-full" style={{ backgroundColor: accent }} />
      </div>
      {children}
    </div>
  );
}

function MetricGauge({ label, value, percent, icon, hint }: { label: string; value: string; percent: number; icon: React.ReactNode; hint: string }) {
  const safe = Math.max(0, Math.min(100, percent));
  const tone = safe >= 90 ? 'bg-danger' : safe >= 75 ? 'bg-warning' : 'bg-brand';
  return (
    <div className="card-base p-5">
      <div className="flex items-center justify-between">
        <span className="flex h-9 w-9 items-center justify-center rounded-xl border border-line bg-elevated text-brand">{icon}</span>
        <span className="text-[11px] font-bold text-muted">{safe.toFixed(0)}%</span>
      </div>
      <p className="mt-3 text-[11px] font-bold uppercase tracking-wider text-muted">{label}</p>
      <p className="mt-0.5 font-display text-xl font-bold tracking-tight text-ink">{value}</p>
      <div className="mt-3 h-1.5 overflow-hidden rounded-full bg-elevated">
        <div className={cn('h-full rounded-full transition-all duration-700', tone)} style={{ width: `${safe}%` }} />
      </div>
      <p className="mt-2 truncate text-[11px] text-muted">{hint}</p>
    </div>
  );
}

/* ------------------------------- Credentials ------------------------------ */

function CredentialsCard({ data }: { data: ServiceDetailData }) {
  const [credentials, setCredentials] = useState<Record<string, unknown> | null>(null);
  const [visible, setVisible] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const reveal = async () => {
    setBusy(true);
    setError(null);
    try {
      const result = await api<{ credentials: Record<string, unknown> }>(`/api/services/${data.id}/reveal`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: '{}' });
      setCredentials(result.credentials);
      setVisible(true);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not reveal credentials.');
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="card-base p-5 sm:p-6">
      <div className="flex items-start justify-between gap-3">
        <div>
          <h2 className="flex items-center gap-2 font-display text-base font-bold text-ink"><KeyRound className="h-4 w-4 text-brand" /> Server credentials</h2>
          <p className="mt-1.5 text-xs leading-relaxed text-muted">
            {data.isGame && data.hasMapping
              ? 'Game servers are managed from this dashboard. Pterodactyl panel passwords are generated securely and never stored or shown.'
              : data.hasCredentials
                ? 'Credentials are encrypted at rest (AES-256-GCM). Reveal only when you are on a private screen.'
                : 'No credentials have been stored yet. Our team adds them after the server is provisioned.'}
          </p>
        </div>
        {data.hasCredentials && (
          <Button type="button" size="sm" variant="secondary" onClick={() => (visible ? setVisible(false) : void reveal())} disabled={busy}>
            {busy ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : visible ? <EyeOff className="h-3.5 w-3.5" /> : <Eye className="h-3.5 w-3.5" />}
            {busy ? 'Decrypting…' : visible ? 'Hide' : 'Reveal'}
          </Button>
        )}
      </div>
      {error && <p className="mt-3 rounded-lg border border-danger/30 bg-danger/10 px-3 py-2 text-xs font-semibold text-danger">{error}</p>}
      {visible && credentials && (
        <dl className="mt-4 space-y-2.5 rounded-xl border border-brand/25 bg-brand-soft/40 p-3.5 text-xs">
          {Object.entries(credentials).filter(([, value]) => value !== null && value !== '' && value !== undefined).map(([key, value]) => (
            <div key={key} className="flex items-center justify-between gap-3">
              <dt className="font-bold capitalize text-muted">{key.replace(/([A-Z])/g, ' $1')}</dt>
              <dd className="min-w-0"><CopyField value={String(value)} label={key} /></dd>
            </div>
          ))}
        </dl>
      )}
    </div>
  );
}

/* ------------------------------ Power controls ----------------------------- */

function PowerControls({ serviceId, disabled }: { serviceId: string; disabled: boolean }) {
  const [busy, setBusy] = useState<string | null>(null);
  const [message, setMessage] = useState<{ ok: boolean; text: string } | null>(null);
  const actions = [
    { signal: 'start', label: 'Start', icon: Play, variant: 'primary' as const },
    { signal: 'restart', label: 'Restart', icon: RefreshCw, variant: 'secondary' as const },
    { signal: 'stop', label: 'Stop', icon: Square, variant: 'secondary' as const },
    { signal: 'kill', label: 'Kill', icon: X, variant: 'danger' as const },
  ];

  const run = async (signal: string) => {
    if (busy) return;
    if (signal === 'kill' && !window.confirm('Force kill the server process? Unsaved game data may be lost.')) return;
    setBusy(signal);
    setMessage(null);
    try {
      await api(`/api/services/${serviceId}/power`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ signal }) });
      setMessage({ ok: true, text: `${signal.charAt(0).toUpperCase() + signal.slice(1)} signal sent to the panel.` });
    } catch (error) {
      setMessage({ ok: false, text: error instanceof Error ? error.message : 'Power action failed.' });
    } finally {
      setBusy(null);
    }
  };

  return (
    <div className="mt-4">
      <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
        {actions.map((action) => (
          <Button key={action.signal} type="button" size="sm" variant={action.variant} onClick={() => void run(action.signal)} disabled={disabled || Boolean(busy)}>
            {busy === action.signal ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <action.icon className="h-3.5 w-3.5" />}
            {action.label}
          </Button>
        ))}
      </div>
      {message && (
        <p className={cn('mt-2.5 text-xs font-semibold', message.ok ? 'text-brand' : 'text-danger')} role="status">{message.text}</p>
      )}
    </div>
  );
}

/* --------------------------------- Console -------------------------------- */

function ConsolePanel({ serviceId, disabled }: { serviceId: string; disabled: boolean }) {
  const [lines, setLines] = useState<{ type: 'out' | 'in' | 'sys'; text: string }[]>([]);
  const [connected, setConnected] = useState(false);
  const [connecting, setConnecting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [input, setInput] = useState('');
  const wsRef = useRef<WebSocket | null>(null);
  const scrollRef = useRef<HTMLDivElement>(null);

  const append = useCallback((type: 'out' | 'in' | 'sys', text: string) => {
    setLines((current) => [...current.slice(-250), { type, text }]);
  }, []);

  useEffect(() => {
    const el = scrollRef.current;
    if (el) el.scrollTop = el.scrollHeight;
  }, [lines]);

  const disconnect = useCallback(() => {
    if (wsRef.current) {
      try {
        wsRef.current.close();
      } catch {
        /* ignore */
      }
      wsRef.current = null;
    }
    setConnected(false);
    setConnecting(false);
  }, []);

  useEffect(() => () => disconnect(), [disconnect]);

  const connect = async () => {
    if (connecting || connected) return;
    setConnecting(true);
    setError(null);
    try {
      const { token, socket } = await api<{ token: string; socket: string }>(`/api/services/${serviceId}/console`);
      const ws = new WebSocket(socket);
      wsRef.current = ws;
      ws.onopen = () => {
        ws.send(JSON.stringify({ event: 'auth', args: [token] }));
      };
      ws.onmessage = (event) => {
        try {
          const message = JSON.parse(String(event.data)) as { event?: string; args?: unknown[] };
          if (message.event === 'auth success') {
            setConnected(true);
            setConnecting(false);
            append('sys', 'Connected to server console.');
          } else if (message.event === 'console output' && Array.isArray(message.args)) {
            message.args.forEach((line) => append('out', String(line)));
          } else if (message.event === 'status' && Array.isArray(message.args)) {
            append('sys', `Server status: ${String(message.args[0])}`);
          } else if (message.event === 'token expiring') {
            append('sys', 'Console token is expiring. Reconnect to continue receiving output.');
          } else if (message.event === 'token expired') {
            append('sys', 'Console token expired.');
            setConnected(false);
            ws.close();
          }
        } catch {
          /* ignore malformed frames */
        }
      };
      ws.onerror = () => {
        setError('Console connection failed. The panel WebSocket may be unreachable from this browser (check WSS/SSL settings).');
        setConnecting(false);
        setConnected(false);
      };
      ws.onclose = () => {
        setConnected(false);
        setConnecting(false);
      };
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not get console credentials.');
      setConnecting(false);
    }
  };

  const send = async () => {
    const command = input.trim();
    if (!command || disabled) return;
    if (!connected || !wsRef.current || wsRef.current.readyState !== WebSocket.OPEN) {
      setError('Console is not connected. Click Connect console first.');
      return;
    }
    wsRef.current.send(JSON.stringify({ event: 'send command', args: [command] }));
    append('in', `> ${command}`);
    setInput('');
  };

  return (
    <div id="console-live" className="card-base flex flex-col overflow-hidden">
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-line px-5 py-4">
        <div>
          <h2 className="flex items-center gap-2 font-display text-base font-bold text-ink"><Terminal className="h-4 w-4 text-brand" /> Live console</h2>
          <p className="mt-0.5 text-xs text-muted">WebSocket stream from your Pterodactyl node. Session tokens are requested server-side after ownership checks.</p>
        </div>
        <div className="flex items-center gap-2">
          {connected ? (
            <Button type="button" size="sm" variant="secondary" onClick={disconnect}><X className="h-3.5 w-3.5" /> Disconnect</Button>
          ) : (
            <Button type="button" size="sm" onClick={() => void connect()} disabled={connecting || disabled}>
              {connecting ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Terminal className="h-3.5 w-3.5" />}
              {connecting ? 'Connecting…' : 'Connect console'}
            </Button>
          )}
        </div>
      </div>
      {error && <div className="mx-4 mt-3 flex items-start gap-2 rounded-xl border border-warning/30 bg-warning/10 px-3.5 py-2.5 text-xs text-warning"><AlertCircle className="mt-0.5 h-3.5 w-3.5 shrink-0" /><span>{error}</span></div>}
      {disabled && <div className="mx-4 mt-3 rounded-xl border border-warning/30 bg-warning/10 px-3.5 py-2.5 text-xs text-warning">This server is suspended. Console input is disabled.</div>}
      <div ref={scrollRef} className="always-dark mx-4 mt-3 h-[300px] overflow-y-auto rounded-xl border border-white/10 bg-[#090E0B] p-3.5 font-mono text-xs leading-relaxed text-[#D6E0D8]">
        {lines.length === 0 ? (
          <div className="flex h-full flex-col items-center justify-center gap-2 text-center text-white/35">
            <Terminal className="h-7 w-7" />
            <p>{connected ? 'Console connected. Output will appear here.' : 'Console is not connected.'}</p>
            <p className="max-w-xs text-[10px] leading-relaxed">Click “Connect console” to open a live WebSocket to your server. Commands you send appear here with your output.</p>
          </div>
        ) : (
          lines.map((line, index) => (
            <div key={index} className={cn('whitespace-pre-wrap break-words', line.type === 'in' ? 'text-[#A6FF4D]' : line.type === 'sys' ? 'text-white/40 italic' : 'text-[#D6E0D8]')}>
              {line.text}
            </div>
          ))
        )}
      </div>
      <form
        className="flex items-center gap-2 p-4"
        onSubmit={(event) => {
          event.preventDefault();
          void send();
        }}
      >
        <span className="font-mono text-sm font-bold text-brand">&gt;</span>
        <input
          className="input-base flex-1 font-mono text-xs"
          placeholder={connected ? 'Type a server command…' : 'Connect to send commands'}
          value={input}
          onChange={(event) => setInput(event.target.value)}
          disabled={!connected || disabled}
          maxLength={1000}
          aria-label="Server console command"
        />
        <Button type="submit" size="md" disabled={!connected || disabled || !input.trim()}><Zap className="h-4 w-4" /> Send</Button>
      </form>
    </div>
  );
}

/* -------------------------------- Activity -------------------------------- */

function ActivityPanel({ serviceId }: { serviceId: string }) {
  const [activity, setActivity] = useState<{ id: string; event: string; description: string; timestamp: string; isApi: boolean }[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const result = await api<{ activity: { id: string; event: string; description: string; timestamp: string; isApi: boolean }[] }>(`/api/services/${serviceId}/activity`);
      setActivity(result.activity);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not load activity.');
    } finally {
      setLoading(false);
    }
  }, [serviceId]);

  useEffect(() => {
    void load();
  }, [load]);

  return (
    <div className="card-base flex flex-col overflow-hidden">
      <div className="flex items-center justify-between gap-3 border-b border-line px-5 py-4">
        <div>
          <h2 className="flex items-center gap-2 font-display text-base font-bold text-ink"><Clock className="h-4 w-4 text-brand" /> Activity log</h2>
          <p className="mt-0.5 text-xs text-muted">Recent events reported by Pterodactyl.</p>
        </div>
        <Button type="button" size="sm" variant="ghost" onClick={() => void load()} disabled={loading}><RefreshCw className={cn('h-3.5 w-3.5', loading && 'animate-spin')} /> Refresh</Button>
      </div>
      <div className="flex-1 overflow-y-auto p-4" style={{ maxHeight: 430 }}>
        {loading && !activity ? (
          <div className="space-y-3">{Array.from({ length: 5 }).map((_, index) => <Skeleton key={index} className="h-12" />)}</div>
        ) : error ? (
          <div className="flex items-start gap-2 rounded-xl border border-warning/30 bg-warning/10 px-3.5 py-3 text-xs leading-relaxed text-warning"><AlertCircle className="mt-0.5 h-3.5 w-3.5 shrink-0" /><span>{error}</span></div>
        ) : activity && activity.length > 0 ? (
          <ol className="relative space-y-3.5 before:absolute before:bottom-2 before:left-[7px] before:top-2 before:w-px before:bg-line">
            {activity.map((item) => (
              <li key={item.id} className="relative flex gap-3.5 pl-0">
                <span className="relative z-10 mt-1.5 h-3.5 w-3.5 shrink-0 rounded-full border-2 border-card bg-brand" />
                <div className="min-w-0 flex-1">
                  <p className="text-xs font-semibold leading-relaxed text-ink">{item.description || item.event}</p>
                  <p className="mt-0.5 text-[10px] text-muted">{formatDateTime(item.timestamp)} {item.isApi ? '· via API' : ''}</p>
                </div>
              </li>
            ))}
          </ol>
        ) : (
          <EmptyState compact icon={Clock} title="No activity recorded yet" description="Power actions, installs and backups will appear here once the panel reports them." />
        )}
      </div>
    </div>
  );
}

/* -------------------------------- Backups --------------------------------- */

function BackupsPanel({ serviceId }: { serviceId: string }) {
  const [backups, setBackups] = useState<{ uuid: string; name: string; bytes: number; createdAt: string; isSuccessful: boolean }[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const result = await api<{ backups: { uuid: string; name: string; bytes: number; createdAt: string; isSuccessful: boolean }[] }>(`/api/services/${serviceId}/backups`);
      setBackups(result.backups);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not load backups.');
    } finally {
      setLoading(false);
    }
  }, [serviceId]);

  useEffect(() => {
    void load();
  }, [load]);

  const create = async () => {
    const name = window.prompt('Backup name (optional)', `backup-${new Date().toISOString().slice(0, 10)}`);
    if (name === null) return;
    setBusy('create');
    setError(null);
    try {
      await api(`/api/services/${serviceId}/backups-create`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ name: name.trim() || undefined }) });
      await load();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not create backup.');
    } finally {
      setBusy(null);
    }
  };

  const remove = async (uuid: string) => {
    if (!window.confirm('Delete this backup permanently?')) return;
    setBusy(uuid);
    setError(null);
    try {
      await api(`/api/services/${serviceId}/backups-delete`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ uuid }) });
      await load();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not delete backup.');
    } finally {
      setBusy(null);
    }
  };

  return (
    <div className="card-base overflow-hidden">
      <div className="flex items-center justify-between gap-3 border-b border-line px-5 py-4">
        <div>
          <h2 className="flex items-center gap-2 font-display text-base font-bold text-ink"><Database className="h-4 w-4 text-brand" /> Backups</h2>
          <p className="mt-0.5 text-xs text-muted">Managed on your Pterodactyl server. Backup slots depend on your plan.</p>
        </div>
        <Button type="button" size="sm" onClick={() => void create()} disabled={busy !== null}>
          {busy === 'create' ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Database className="h-3.5 w-3.5" />} Create backup
        </Button>
      </div>
      <div className="p-4">
        {error && <div className="mb-3 flex items-start gap-2 rounded-xl border border-warning/30 bg-warning/10 px-3.5 py-2.5 text-xs leading-relaxed text-warning"><AlertCircle className="mt-0.5 h-3.5 w-3.5 shrink-0" /><span>{error}</span></div>}
        {loading && !backups ? (
          <div className="space-y-2.5">{Array.from({ length: 3 }).map((_, index) => <Skeleton key={index} className="h-12" />)}</div>
        ) : backups && backups.length > 0 ? (
          <ul className="space-y-2">
            {backups.map((backup) => (
              <li key={backup.uuid} className="flex items-center gap-3 rounded-xl border border-line bg-elevated/40 px-3.5 py-2.5">
                <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-brand-soft text-brand"><Database className="h-3.5 w-3.5" /></span>
                <div className="min-w-0 flex-1">
                  <p className="truncate text-xs font-bold text-ink">{backup.name}</p>
                  <p className="mt-0.5 text-[10px] text-muted">{formatBytes(backup.bytes)} · {formatDateTime(backup.createdAt)}</p>
                </div>
                <Badge variant={backup.isSuccessful ? 'success' : 'warning'}>{backup.isSuccessful ? 'Complete' : 'Incomplete'}</Badge>
                <button type="button" onClick={() => void remove(backup.uuid)} disabled={busy !== null} aria-label={`Delete backup ${backup.name}`} className="flex h-8 w-8 items-center justify-center rounded-lg text-muted transition hover:bg-danger/10 hover:text-danger disabled:opacity-50">
                  {busy === backup.uuid ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Trash2 className="h-3.5 w-3.5" />}
                </button>
              </li>
            ))}
          </ul>
        ) : (
          <EmptyState compact icon={Database} title="No backups yet" description="Create a backup before big updates or player events. Backups use your server's allocated slots." />
        )}
      </div>
    </div>
  );
}

/* -------------------------------- Startup --------------------------------- */

function StartupPanel({ serviceId }: { serviceId: string }) {
  const [startup, setStartup] = useState<{ startupCommand: string; variables: { name: string; key: string; value: string; editable: boolean; description: string }[] } | null>(null);
  const [values, setValues] = useState<Record<string, string>>({});
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState<string | null>(null);
  const [saved, setSaved] = useState<string | null>(null);

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const result = await api<{ startupCommand: string; variables: { name: string; key: string; value: string; editable: boolean; description: string }[] }>(`/api/services/${serviceId}/startup`);
      setStartup(result);
      setValues(Object.fromEntries(result.variables.map((variable) => [variable.key, variable.value])));
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not load startup settings.');
    } finally {
      setLoading(false);
    }
  }, [serviceId]);

  useEffect(() => {
    void load();
  }, [load]);

  const save = async (key: string) => {
    setSaving(key);
    setError(null);
    setSaved(null);
    try {
      await api(`/api/services/${serviceId}/startup-variable`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ key, value: values[key] ?? '' }) });
      setSaved(key);
      window.setTimeout(() => setSaved(null), 2000);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not save this setting.');
    } finally {
      setSaving(null);
    }
  };

  return (
    <div className="card-base overflow-hidden">
      <div className="flex items-center justify-between gap-3 border-b border-line px-5 py-4">
        <div>
          <h2 className="flex items-center gap-2 font-display text-base font-bold text-ink"><FileText className="h-4 w-4 text-brand" /> Startup settings</h2>
          <p className="mt-0.5 text-xs text-muted">Editable egg variables where your panel allows changes.</p>
        </div>
        <Button type="button" size="sm" variant="ghost" onClick={() => void load()} disabled={loading || saving !== null}><RefreshCw className={cn('h-3.5 w-3.5', loading && 'animate-spin')} /> Refresh</Button>
      </div>
      <div className="space-y-3 p-4">
        {error && <div className="flex items-start gap-2 rounded-xl border border-warning/30 bg-warning/10 px-3.5 py-2.5 text-xs leading-relaxed text-warning"><AlertCircle className="mt-0.5 h-3.5 w-3.5 shrink-0" /><span>{error}</span></div>}
        {loading && !startup ? (
          <div className="space-y-2.5">{Array.from({ length: 3 }).map((_, index) => <Skeleton key={index} className="h-12" />)}</div>
        ) : startup ? (
          <>
            {startup.startupCommand && (
              <div className="rounded-xl border border-line bg-elevated/50 px-3.5 py-2.5">
                <p className="text-[10px] font-bold uppercase tracking-wider text-muted">Startup command</p>
                <code className="mt-1 block break-all font-mono text-[11px] text-ink">{startup.startupCommand}</code>
              </div>
            )}
            {startup.variables.length === 0 ? (
              <EmptyState compact icon={FileText} title="No editable startup variables" description="This egg does not expose any variables to the Client API." />
            ) : (
              startup.variables.map((variable) => (
                <div key={variable.key}>
                  <div className="mb-1.5 flex items-center justify-between gap-2">
                    <label htmlFor={`var-${variable.key}`} className="text-xs font-bold text-ink">{variable.name} <span className="font-mono text-[10px] font-normal text-muted">({variable.key})</span></label>
                    {!variable.editable && <Badge variant="outline">Read only</Badge>}
                  </div>
                  <div className="flex gap-2">
                    <input
                      id={`var-${variable.key}`}
                      className="input-base flex-1 font-mono text-xs"
                      value={values[variable.key] ?? ''}
                      onChange={(event) => setValues((current) => ({ ...current, [variable.key]: event.target.value }))}
                      disabled={!variable.editable || saving !== null}
                      maxLength={500}
                    />
                    {variable.editable && (
                      <Button type="button" size="md" variant="secondary" onClick={() => void save(variable.key)} disabled={saving !== null || (values[variable.key] ?? '') === variable.value} className="shrink-0">
                        {saving === variable.key ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : saved === variable.key ? <CheckCircle2 className="h-3.5 w-3.5 text-brand" /> : <Save className="h-3.5 w-3.5" />}
                        {saved === variable.key ? 'Saved' : 'Save'}
                      </Button>
                    )}
                  </div>
                  {variable.description && <p className="mt-1 text-[10px] leading-relaxed text-muted">{variable.description}</p>}
                </div>
              ))
            )}
          </>
        ) : null}
      </div>
    </div>
  );
}

/* ---------------------------------- Files --------------------------------- */

function FilesPanel({ serviceId }: { serviceId: string }) {
  const [directory, setDirectory] = useState('/');
  const [files, setFiles] = useState<{ name: string; size: number; isFile: boolean; isSymlink: boolean; modifiedAt: string; mode: string }[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);

  const load = async (dir = directory) => {
    setLoading(true);
    setError(null);
    try {
      const result = await api<{ files: { name: string; size: number; isFile: boolean; isSymlink: boolean; modifiedAt: string; mode: string }[] }>(`/api/services/${serviceId}/files?directory=${encodeURIComponent(dir)}`);
      setFiles(result.files);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not list server files.');
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="card-base overflow-hidden">
      <div className="flex flex-col gap-3 border-b border-line px-5 py-4 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h2 className="flex items-center gap-2 font-display text-base font-bold text-ink"><FolderOpen className="h-4 w-4 text-brand" /> Server files</h2>
          <p className="mt-0.5 text-xs text-muted">Read-only directory listing from your Pterodactyl server. Use your panel for uploads and edits.</p>
        </div>
        <form
          className="flex items-center gap-2"
          onSubmit={(event) => {
            event.preventDefault();
            void load(directory);
          }}
        >
          <input className="input-base h-9 w-44 font-mono text-xs" value={directory} onChange={(event) => setDirectory(event.target.value)} aria-label="Directory path" />
          <Button type="submit" size="sm" variant="secondary" disabled={loading}><FolderOpen className="h-3.5 w-3.5" /> {loading ? 'Loading…' : 'Browse'}</Button>
        </form>
      </div>
      <div className="p-4">
        {error && <div className="mb-3 flex items-start gap-2 rounded-xl border border-warning/30 bg-warning/10 px-3.5 py-2.5 text-xs leading-relaxed text-warning"><AlertCircle className="mt-0.5 h-3.5 w-3.5 shrink-0" /><span>{error}</span></div>}
        {!files && !loading && !error && (
          <EmptyState compact icon={FolderOpen} title="Browse your server directory" description="List the files in your server's root folder. File editing stays in the Pterodactyl panel to keep permissions and egg-specific rules intact." />
        )}
        {loading && !files && <div className="space-y-2.5">{Array.from({ length: 4 }).map((_, index) => <Skeleton key={index} className="h-10" />)}</div>}
        {files && files.length === 0 && <EmptyState compact icon={FolderOpen} title="This folder is empty" description="Try another directory or reinstall the server to populate files." />}
        {files && files.length > 0 && (
          <div className="overflow-x-auto">
            <table className="w-full min-w-[520px] text-left text-xs">
              <thead>
                <tr className="border-b border-line text-[10px] font-bold uppercase tracking-wider text-muted">
                  <th className="px-2 py-2">Name</th><th className="px-2 py-2">Size</th><th className="px-2 py-2">Modified</th><th className="px-2 py-2">Mode</th>
                </tr>
              </thead>
              <tbody>
                {files.map((file) => (
                  <tr key={file.name} className="border-b border-line/60 last:border-0">
                    <td className="px-2 py-2 font-mono font-semibold text-ink"><span className={cn('mr-2 inline-block h-2 w-2 rounded-sm', file.isFile ? 'bg-brand/60' : 'bg-info/70')} />{file.name}{file.isSymlink ? ' ↗' : ''}</td>
                    <td className="px-2 py-2 text-muted">{file.isFile ? formatBytes(file.size) : '—'}</td>
                    <td className="px-2 py-2 text-muted">{formatDateTime(file.modifiedAt)}</td>
                    <td className="px-2 py-2 font-mono text-[10px] text-muted">{file.mode}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </div>
  );
}
