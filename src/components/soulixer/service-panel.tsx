'use client';

import { useEffect, useMemo, useState } from 'react';
import { useRouter } from 'next/navigation';
import {
  Activity, Archive, CalendarClock, Cpu, Database, FolderOpen, HardDrive, LayoutDashboard, Loader2, MemoryStick, Network, Play, Power, RefreshCw, RotateCw, Settings, ShieldAlert, SlidersHorizontal, Square, Terminal, Users, Wifi,
} from 'lucide-react';
import { Badge, Button, StatusBadge } from '@/components/ui';
import { Card, ConfirmDialog, EmptyLine, ErrorAlert, Feedback, Labeled, LoadingBlock, formatBytes, formatUptime, soulixerCall, useLoad } from '@/components/soulixer/ui';
import { BackupsTab, DatabaseTab, NetworkTab, ScheduleTab, StartupTab, UsersTab } from '@/components/soulixer/manage-tabs';
import { FilesTab } from '@/components/soulixer/files-tab';

type TabKey = 'overview' | 'console' | 'files' | 'database' | 'schedule' | 'users' | 'backups' | 'network' | 'startup' | 'settings' | 'activity';

const TABS: { key: TabKey; label: string; icon: typeof LayoutDashboard }[] = [
  { key: 'overview', label: 'Overview', icon: LayoutDashboard },
  { key: 'console', label: 'Console', icon: Terminal },
  { key: 'files', label: 'Files', icon: FolderOpen },
  { key: 'database', label: 'Database', icon: Database },
  { key: 'schedule', label: 'Schedule', icon: CalendarClock },
  { key: 'users', label: 'Users', icon: Users },
  { key: 'backups', label: 'Backups', icon: Archive },
  { key: 'network', label: 'Network', icon: Network },
  { key: 'startup', label: 'Startup', icon: SlidersHorizontal },
  { key: 'settings', label: 'Settings', icon: Settings },
  { key: 'activity', label: 'Activity', icon: Activity },
];

export function SoulixerServicePanel({
  serviceId,
  serviceName,
  canAdmin,
  ownerOverride,
}: {
  serviceId: number;
  serviceName: string;
  canAdmin: boolean;
  ownerOverride: boolean;
}) {
  const [tab, setTab] = useState<TabKey>('overview');
  const [powerBusy, setPowerBusy] = useState<string | null>(null);
  const [powerFeedback, setPowerFeedback] = useState<{ ok: boolean; text: string } | null>(null);
  const [refreshKey, setRefreshKey] = useState(0);
  const [confirmKill, setConfirmKill] = useState(false);
  const [confirmStop, setConfirmStop] = useState(false);

  const sendPower = async (signal: 'start' | 'stop' | 'restart') => {
    setPowerBusy(signal);
    setPowerFeedback(null);
    try {
      await soulixerCall(`/services/${serviceId}/power`, 'POST', { signal });
      setPowerFeedback({ ok: true, text: `Power signal "${signal}" accepted. The state changes in a moment.` });
      setRefreshKey((value) => value + 1);
    } catch (err) {
      setPowerFeedback({ ok: false, text: err instanceof Error ? err.message : 'Could not send the power signal.' });
    } finally {
      setPowerBusy(null);
    }
  };

  const kill = async () => {
    setPowerBusy('kill');
    setPowerFeedback(null);
    try {
      await soulixerCall(`/services/${serviceId}/power/kill`, 'POST', { confirmation: 'CONFIRM' });
      setPowerFeedback({ ok: true, text: 'Server process killed.' });
      setConfirmKill(false);
      setRefreshKey((value) => value + 1);
    } catch (err) {
      setPowerFeedback({ ok: false, text: err instanceof Error ? err.message : 'Could not kill the server process.' });
    } finally {
      setPowerBusy(null);
    }
  };

  return (
    <div className="space-y-5">
      <div className="card-base p-5">
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div className="min-w-0">
            <p className="text-[10px] font-bold uppercase tracking-[0.18em] text-muted">Game service · #{serviceId}</p>
            <h1 className="mt-1 break-words font-display text-2xl font-bold tracking-tight text-ink">{serviceName}</h1>
            <div className="mt-2 flex flex-wrap items-center gap-2">
              {ownerOverride && <Badge variant="warning"><ShieldAlert className="h-3 w-3" aria-hidden="true" /> Owner access — not assigned to you</Badge>}
              {canAdmin && <Badge variant="info">Administrator controls enabled</Badge>}
              {!canAdmin && <Badge variant="outline">Customer panel</Badge>}
            </div>
          </div>
          <div className="flex flex-wrap items-center gap-2" role="group" aria-label="Power controls">
            <Button type="button" size="md" className="min-h-[44px] min-w-[104px]" onClick={() => void sendPower('start')} disabled={powerBusy !== null} aria-label="Start server">{powerBusy === 'start' ? <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" /> : <Play className="h-4 w-4" aria-hidden="true" />} {powerBusy === 'start' ? 'Starting…' : 'Start'}</Button>
            <Button type="button" size="md" className="min-h-[44px] min-w-[104px]" variant="secondary" onClick={() => void sendPower('restart')} disabled={powerBusy !== null} aria-label="Restart server">{powerBusy === 'restart' ? <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" /> : <RotateCw className="h-4 w-4" aria-hidden="true" />} {powerBusy === 'restart' ? 'Restarting…' : 'Restart'}</Button>
            <Button type="button" size="md" className="min-h-[44px] min-w-[104px]" variant="secondary" onClick={() => setConfirmStop(true)} disabled={powerBusy !== null} aria-label="Stop server">{powerBusy === 'stop' ? <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" /> : <Square className="h-4 w-4" aria-hidden="true" />} {powerBusy === 'stop' ? 'Stopping…' : 'Stop'}</Button>
            {canAdmin && <Button type="button" size="md" className="min-h-[44px]" variant="danger" onClick={() => setConfirmKill(true)} disabled={powerBusy !== null} aria-label="Force kill server process"><Power className="h-4 w-4" aria-hidden="true" /> Kill</Button>}
          </div>
        </div>
        {powerFeedback && <div className="mt-3"><Feedback message={powerFeedback} /></div>}
      </div>

      <div className="grid gap-5 lg:grid-cols-[220px_minmax(0,1fr)]">
        {/* Desktop sidebar: dark-panel styling through the existing theme tokens, with an active-item highlight. */}
        <div className="hidden lg:block">
          <nav aria-label="Service sections" className="card-base sticky top-24 overflow-hidden p-2">
            <div role="tablist" aria-orientation="vertical" className="space-y-0.5">
              {TABS.map((item) => {
                const Icon = item.icon;
                const active = tab === item.key;
                return (
                  <button
                    key={item.key}
                    type="button"
                    role="tab"
                    id={`service-tab-${item.key}`}
                    aria-selected={active}
                    aria-controls={`service-panel-${item.key}`}
                    onClick={() => setTab(item.key)}
                    className={`flex w-full items-center gap-2.5 rounded-xl px-3 py-2.5 text-left text-sm font-semibold transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand/60 motion-reduce:transition-none ${active ? 'bg-brand text-brand-ink shadow-soft' : 'text-muted hover:bg-elevated hover:text-ink'}`}
                  >
                    <Icon className="h-[18px] w-[18px] shrink-0" strokeWidth={active ? 2.3 : 1.8} aria-hidden="true" />
                    {item.label}
                  </button>
                );
              })}
            </div>
          </nav>
        </div>

        <div className="min-w-0">
          {/* Mobile: horizontal scrollable tab bar. */}
          <div className="lg:hidden">
            <div role="tablist" aria-label="Service sections" className="no-scrollbar -mx-1 mb-4 flex gap-1.5 overflow-x-auto px-1 pb-1">
              {TABS.map((item) => {
                const Icon = item.icon;
                const active = tab === item.key;
                return (
                  <button
                    key={item.key}
                    type="button"
                    role="tab"
                    aria-selected={active}
                    onClick={() => setTab(item.key)}
                    className={`inline-flex shrink-0 items-center gap-2 rounded-xl border px-3 py-2 text-xs font-bold transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand/60 ${active ? 'border-brand bg-brand text-brand-ink' : 'border-line bg-card text-muted hover:text-ink'}`}
                  >
                    <Icon className="h-4 w-4" aria-hidden="true" /> {item.label}
                  </button>
                );
              })}
            </div>
          </div>

          <div role="tabpanel" id={`service-panel-${tab}`} aria-labelledby={`service-tab-${tab}`} className="min-w-0">
            {tab === 'overview' && <OverviewTab serviceId={serviceId} serviceName={serviceName} refreshKey={refreshKey} />}
            {tab === 'console' && <ConsoleTab serviceId={serviceId} />}
            {tab === 'files' && <FilesTab serviceId={serviceId} />}
            {tab === 'database' && <DatabaseTab serviceId={serviceId} canAdmin={canAdmin} />}
            {tab === 'schedule' && <ScheduleTab serviceId={serviceId} />}
            {tab === 'users' && <UsersTab serviceId={serviceId} />}
            {tab === 'backups' && <BackupsTab serviceId={serviceId} canAdmin={canAdmin} />}
            {tab === 'network' && <NetworkTab serviceId={serviceId} />}
            {tab === 'startup' && <StartupTab serviceId={serviceId} canAdmin={canAdmin} />}
            {tab === 'settings' && <SettingsTab serviceId={serviceId} serviceName={serviceName} canAdmin={canAdmin} />}
            {tab === 'activity' && <ActivityTab serviceId={serviceId} />}
          </div>
        </div>
      </div>

      {confirmStop && (
        <ConfirmDialog
          title="Stop server"
          message={<p>Stop this server now? Players and clients will disconnect.</p>}
          confirmLabel="Stop server"
          busy={powerBusy === 'stop'}
          onClose={() => setConfirmStop(false)}
          onConfirm={() => {
            void sendPower('stop').then(() => setConfirmStop(false));
          }}
        />
      )}
      {confirmKill && (
        <ConfirmDialog
          title="Force kill server process"
          message={<p>This immediately terminates the running process and can corrupt unsaved data. Use it only when a normal stop does not work.</p>}
          confirmLabel="Kill server"
          busy={powerBusy === 'kill'}
          onClose={() => setConfirmKill(false)}
          onConfirm={() => void kill()}
        />
      )}
    </div>
  );
}

/* -------------------------------- Overview ------------------------------- */

interface Details {
  service_id: number;
  name: string | null;
  uuid: string;
  node: string;
  limits: { cpu: number; memory: number; disk: number };
}
interface Resources {
  service_id: number;
  state: 'running' | 'offline' | 'starting' | 'stopping' | 'unknown';
  resources: { cpu_absolute: number; memory_bytes: number; disk_bytes: number; network_rx_bytes: number; network_tx_bytes: number; uptime: number };
  updated_at: string | null;
}

function OverviewTab({ serviceId, serviceName, refreshKey }: { serviceId: number; serviceName: string; refreshKey: number }) {
  const { data, error, loading, reload } = useLoad<{ details: Details; resources: Resources }>(async () => {
    const [details, resources] = await Promise.all([
      soulixerCall<Details>(`/services/${serviceId}`),
      soulixerCall<Resources>(`/services/${serviceId}/resources`),
    ]);
    return { details, resources };
  }, [serviceId, refreshKey]);

  useEffect(() => {
    const timer = setInterval(() => {
      if (!document.hidden) reload();
    }, 12000);
    return () => clearInterval(timer);
  }, [reload]);

  if (loading && !data) return <LoadingBlock label="Loading service overview…" />;
  if (error) return <ErrorAlert message={error} onRetry={reload} />;
  if (!data) return <EmptyLine>No service details were returned.</EmptyLine>;

  const { details, resources } = data;
  const stateLabel: Record<string, string> = { running: 'Running', offline: 'Offline', starting: 'Starting', stopping: 'Stopping', unknown: 'Unknown' };
  const stateVariant: Record<string, 'success' | 'neutral' | 'info' | 'warning'> = { running: 'success', offline: 'neutral', starting: 'info', stopping: 'warning', unknown: 'neutral' };
  const usage = resources.resources ?? { cpu_absolute: 0, memory_bytes: 0, disk_bytes: 0, network_rx_bytes: 0, network_tx_bytes: 0, uptime: 0 };

  return (
    <div className="space-y-4">
      <Card title="Live status" description={`Updated ${resources.updated_at ? new Date(resources.updated_at).toLocaleString() : 'just now'}`} actions={<Button type="button" size="sm" variant="secondary" onClick={reload} disabled={loading}><RefreshCw className={`h-3.5 w-3.5 ${loading ? 'animate-spin motion-reduce:animate-none' : ''}`} aria-hidden="true" /> Refresh</Button>}>
        <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
          <div className="rounded-xl border border-line bg-elevated/40 p-4">
            <p className="text-[10px] font-bold uppercase tracking-wider text-muted">Power state</p>
            <div className="mt-1.5"><Badge variant={stateVariant[resources.state] ?? 'neutral'}><span className="h-1.5 w-1.5 rounded-full bg-current" aria-hidden="true" /> {stateLabel[resources.state] ?? resources.state}</Badge></div>
          </div>
          <div className="rounded-xl border border-line bg-elevated/40 p-4">
            <p className="flex items-center gap-1.5 text-[10px] font-bold uppercase tracking-wider text-muted"><Cpu className="h-3 w-3" aria-hidden="true" /> CPU</p>
            <p className="mt-1 font-display text-xl font-extrabold text-ink">{Number(usage.cpu_absolute ?? 0).toFixed(1)}%</p>
          </div>
          <div className="rounded-xl border border-line bg-elevated/40 p-4">
            <p className="flex items-center gap-1.5 text-[10px] font-bold uppercase tracking-wider text-muted"><MemoryStick className="h-3 w-3" aria-hidden="true" /> Memory</p>
            <p className="mt-1 font-display text-xl font-extrabold text-ink">{formatBytes(usage.memory_bytes)}</p>
          </div>
          <div className="rounded-xl border border-line bg-elevated/40 p-4">
            <p className="flex items-center gap-1.5 text-[10px] font-bold uppercase tracking-wider text-muted"><HardDrive className="h-3 w-3" aria-hidden="true" /> Disk</p>
            <p className="mt-1 font-display text-xl font-extrabold text-ink">{formatBytes(usage.disk_bytes)}</p>
          </div>
          <div className="rounded-xl border border-line bg-elevated/40 p-4">
            <p className="flex items-center gap-1.5 text-[10px] font-bold uppercase tracking-wider text-muted"><Wifi className="h-3 w-3" aria-hidden="true" /> Network</p>
            <p className="mt-1 text-sm font-bold text-ink">↓ {formatBytes(usage.network_rx_bytes)} · ↑ {formatBytes(usage.network_tx_bytes)}</p>
          </div>
          <div className="rounded-xl border border-line bg-elevated/40 p-4">
            <p className="text-[10px] font-bold uppercase tracking-wider text-muted">Uptime</p>
            <p className="mt-1 font-display text-xl font-extrabold text-ink">{formatUptime(usage.uptime ?? 0)}</p>
          </div>
        </div>
      </Card>

      <Card title="Server details">
        <dl className="grid gap-x-6 gap-y-3 text-sm sm:grid-cols-2">
          <div><dt className="text-[11px] font-bold uppercase tracking-wider text-muted">Service name</dt><dd className="mt-0.5 font-semibold text-ink">{details.name ?? serviceName}</dd></div>
          <div><dt className="text-[11px] font-bold uppercase tracking-wider text-muted">Service ID</dt><dd className="mt-0.5 font-mono font-semibold text-ink">#{details.service_id}</dd></div>
          <div><dt className="text-[11px] font-bold uppercase tracking-wider text-muted">Server UUID</dt><dd className="mt-0.5 break-all font-mono text-xs font-semibold text-ink">{details.uuid}</dd></div>
          <div><dt className="text-[11px] font-bold uppercase tracking-wider text-muted">Node</dt><dd className="mt-0.5 font-semibold text-ink">{details.node}</dd></div>
          <div><dt className="text-[11px] font-bold uppercase tracking-wider text-muted">CPU limit</dt><dd className="mt-0.5 font-semibold text-ink">{details.limits?.cpu ?? 0}%</dd></div>
          <div><dt className="text-[11px] font-bold uppercase tracking-wider text-muted">Memory limit</dt><dd className="mt-0.5 font-semibold text-ink">{details.limits?.memory ?? 0} MB</dd></div>
          <div><dt className="text-[11px] font-bold uppercase tracking-wider text-muted">Disk limit</dt><dd className="mt-0.5 font-semibold text-ink">{details.limits?.disk ?? 0} MB</dd></div>
        </dl>
      </Card>
    </div>
  );
}

/* -------------------------------- Console -------------------------------- */

function stripAnsi(text: string): string {
  // eslint-disable-next-line no-control-regex
  return text.replace(/\u001b\[[0-9;?]*[ -/]*[@-~]/g, '');
}

function ConsoleTab({ serviceId }: { serviceId: number }) {
  const [lines, setLines] = useState<string[]>([]);
  const [logsError, setLogsError] = useState<string | null>(null);
  const [logsLoading, setLogsLoading] = useState(true);
  const [status, setStatus] = useState<'connecting' | 'connected' | 'disconnected'>('disconnected');
  const [statusError, setStatusError] = useState<string | null>(null);
  const [command, setCommand] = useState('');
  const [sending, setSending] = useState(false);
  const [feedback, setFeedback] = useState<{ ok: boolean; text: string } | null>(null);
  const [connectTick, setConnectTick] = useState(0);
  const [logsTick, setLogsTick] = useState(0);

  useEffect(() => {
    let alive = true;
    setLogsLoading(true);
    setLogsError(null);
    soulixerCall<{ lines?: string[] }>(`/services/${serviceId}/console/logs`)
      .then((result) => {
        if (!alive) return;
        setLines((result?.lines ?? []).map((line) => stripAnsi(String(line))));
      })
      .catch((err: unknown) => {
        if (alive) setLogsError(err instanceof Error ? err.message : 'Could not load console output.');
      })
      .finally(() => {
        if (alive) setLogsLoading(false);
      });
    return () => {
      alive = false;
    };
  }, [serviceId, logsTick]);

  useEffect(() => {
    let alive = true;
    let socket: WebSocket | null = null;
    setStatus('connecting');
    setStatusError(null);
    soulixerCall<{ socket: string; token: string }>(`/services/${serviceId}/console/websocket`)
      .then((creds) => {
        if (!alive) return;
        if (!creds?.socket || !creds?.token) throw new Error('The console is unavailable right now. Try again.');
        socket = new WebSocket(creds.socket);
        socket.onopen = () => {
          // Short-lived socket credential from the spec. It is not the reseller API token.
          socket?.send(JSON.stringify({ event: 'auth', args: [creds.token] }));
        };
        socket.onmessage = (event) => {
          try {
            const payload = JSON.parse(String(event.data)) as { event?: string; args?: unknown[] };
            if (payload.event === 'auth success') setStatus('connected');
            if (payload.event === 'console output' && Array.isArray(payload.args)) {
              setLines((current) => [...current.slice(-1999), stripAnsi(String(payload.args?.[0] ?? ''))]);
            }
            if (payload.event === 'status' && Array.isArray(payload.args)) {
              setLines((current) => [...current.slice(-1999), `[status] ${String(payload.args?.[0] ?? '')}`]);
            }
          } catch {
            setLines((current) => [...current.slice(-1999), stripAnsi(String(event.data))]);
          }
        };
        socket.onclose = () => {
          if (alive) setStatus('disconnected');
        };
        socket.onerror = () => {
          if (alive) {
            setStatus('disconnected');
            setStatusError('The live console connection closed. Use Reconnect to get new socket credentials.');
          }
        };
      })
      .catch((err: unknown) => {
        if (!alive) return;
        setStatus('disconnected');
        setStatusError(err instanceof Error ? err.message : 'Could not connect to the live console.');
      });
    return () => {
      alive = false;
      if (socket) socket.close();
    };
  }, [serviceId, connectTick]);

  const sendCommand = async () => {
    const value = command.trim();
    if (!value) return;
    setSending(true);
    setFeedback(null);
    try {
      await soulixerCall(`/services/${serviceId}/console/command`, 'POST', { command: value });
      setLines((current) => [...current.slice(-1999), `> ${value}`]);
      setCommand('');
    } catch (err) {
      setFeedback({ ok: false, text: err instanceof Error ? err.message : 'Could not send the command.' });
    } finally {
      setSending(false);
    }
  };

  const statusBadge = status === 'connected' ? <Badge variant="success">Live console connected</Badge> : status === 'connecting' ? <Badge variant="info">Connecting…</Badge> : <Badge variant="neutral">Live console offline</Badge>;

  return (
    <div className="space-y-4">
      <Card
        title="Console"
        description="Send commands to the running server and watch live output. Output can contain ANSI colour codes, which are removed for display."
        actions={<>{statusBadge}<Button type="button" size="sm" variant="secondary" onClick={() => setConnectTick((value) => value + 1)}><RefreshCw className="h-3.5 w-3.5" aria-hidden="true" /> Reconnect</Button><Button type="button" size="sm" variant="secondary" onClick={() => setLogsTick((value) => value + 1)}>Reload logs</Button></>}
      >
        {statusError && <div className="mb-3"><ErrorAlert message={statusError} onRetry={() => setConnectTick((value) => value + 1)} /></div>}
        {logsError && <div className="mb-3"><ErrorAlert message={logsError} onRetry={() => setLogsTick((value) => value + 1)} /></div>}
        {logsLoading && lines.length === 0 ? <LoadingBlock label="Loading console output…" /> : (
          <pre className="max-h-[420px] min-h-[220px] overflow-auto rounded-xl border border-line bg-elevated/40 p-3 font-mono text-xs leading-relaxed text-ink" aria-live="polite" aria-label="Console output">
            {lines.length === 0 ? 'No console output yet.' : lines.join('\n')}
          </pre>
        )}
        <form className="mt-3 flex flex-wrap items-center gap-2" onSubmit={(event) => { event.preventDefault(); void sendCommand(); }}>
          <label htmlFor="console-command" className="sr-only">Console command</label>
          <input id="console-command" value={command} onChange={(event) => setCommand(event.target.value)} className="input-base h-10 min-w-[200px] flex-1 font-mono text-sm" placeholder="Type a command, for example: list" maxLength={500} autoComplete="off" />
          <Button type="submit" size="md" disabled={sending || !command.trim()}>{sending ? 'Sending…' : 'Send command'}</Button>
        </form>
        <div className="mt-3"><Feedback message={feedback} /></div>
      </Card>
    </div>
  );
}

/* -------------------------------- Settings ------------------------------- */

function SettingsTab({ serviceId, serviceName, canAdmin }: { serviceId: number; serviceName: string; canAdmin: boolean }) {
  const router = useRouter();
  const [name, setName] = useState(serviceName);
  const [description, setDescription] = useState('');
  const [busy, setBusy] = useState<string | null>(null);
  const [feedback, setFeedback] = useState<{ ok: boolean; text: string } | null>(null);
  const [confirmReinstall, setConfirmReinstall] = useState(false);
  const busyLabel = useMemo(() => (busy === 'rename' ? 'Saving…' : ''), [busy]);

  return (
    <div className="space-y-4">
      <Feedback message={feedback} />
      <Card title="Rename server" description="Updates the server name and the display name of this service.">
        <form
          className="grid gap-3 sm:grid-cols-[1fr_1.4fr_auto] sm:items-end"
          onSubmit={(event) => {
            event.preventDefault();
            setBusy('rename');
            setFeedback(null);
            soulixerCall(`/services/${serviceId}/settings`, 'PATCH', { name: name.trim(), description: description.trim() || null })
              .then(() => {
                setFeedback({ ok: true, text: 'Server renamed.' });
                router.refresh();
              })
              .catch((err: unknown) => setFeedback({ ok: false, text: err instanceof Error ? err.message : 'Could not rename the server.' }))
              .finally(() => setBusy(null));
          }}
        >
          <Labeled label="Server name" htmlFor="settings-name"><input id="settings-name" className="input-base h-10 text-sm" value={name} onChange={(event) => setName(event.target.value)} maxLength={120} required /></Labeled>
          <Labeled label="Description (optional)" htmlFor="settings-description"><input id="settings-description" className="input-base h-10 text-sm" value={description} onChange={(event) => setDescription(event.target.value)} maxLength={10_000} placeholder="What this server is used for" /></Labeled>
          <Button type="submit" size="md" disabled={busy !== null || !name.trim()}>{busyLabel || 'Save name'}</Button>
        </form>
      </Card>

      {canAdmin && (
        <Card title="Administrator: reinstall server" description="Runs the current egg installer and can replace server files. Customers cannot run this action.">
          <Button type="button" variant="danger" size="sm" onClick={() => setConfirmReinstall(true)} disabled={busy !== null}><ShieldAlert className="h-3.5 w-3.5" aria-hidden="true" /> Reinstall server</Button>
        </Card>
      )}

      {confirmReinstall && (
        <ConfirmDialog
          title="Reinstall server"
          message={<p>Reinstall this server now? The installer may replace files. Create a backup first.</p>}
          confirmLabel="Reinstall server"
          busy={busy === 'reinstall'}
          onClose={() => setConfirmReinstall(false)}
          onConfirm={() => {
            setBusy('reinstall');
            setFeedback(null);
            soulixerCall(`/services/${serviceId}/settings/reinstall`, 'POST', { confirmation: 'CONFIRM' })
              .then(() => {
                setConfirmReinstall(false);
                setFeedback({ ok: true, text: 'Reinstall started.' });
              })
              .catch((err: unknown) => setFeedback({ ok: false, text: err instanceof Error ? err.message : 'Could not start the reinstall.' }))
              .finally(() => setBusy(null));
          }}
        />
      )}
    </div>
  );
}

/* -------------------------------- Activity ------------------------------- */

interface ActivityEvent { id?: string; event?: string; actor?: string; timestamp?: string; metadata?: Record<string, unknown> }
interface ActivityList { items: ActivityEvent[]; meta?: { current_page?: number; total_pages?: number; has_next?: boolean } | null }

function ActivityTab({ serviceId }: { serviceId: number }) {
  const [page, setPage] = useState(1);
  const { data, error, loading, reload } = useLoad<ActivityList>(() => soulixerCall<ActivityList>(`/services/${serviceId}/activity?page=${page}`), [serviceId, page]);
  const events = data?.items ?? [];
  const totalPages = data?.meta?.total_pages ?? data?.meta?.current_page ?? 1;

  return (
    <Card title="Activity" description="Recent server events for this service." actions={<Button type="button" size="sm" variant="secondary" onClick={reload}><RefreshCw className="h-3.5 w-3.5" aria-hidden="true" /> Refresh</Button>}>
      {loading && !data ? <LoadingBlock /> : error ? <ErrorAlert message={error} onRetry={reload} /> : events.length === 0 ? <EmptyLine>No activity has been recorded for this service.</EmptyLine> : (
        <ul className="divide-y divide-line">
          {events.map((event, index) => (
            <li key={event.id ?? index} className="flex flex-wrap items-start justify-between gap-2 py-2.5 text-xs">
              <div className="min-w-0">
                <p className="font-semibold text-ink">{event.event ?? 'event'}</p>
                <p className="mt-0.5 text-[11px] text-muted">by {event.actor ?? 'unknown'}{event.metadata && Object.keys(event.metadata).length > 0 ? ` · ${JSON.stringify(event.metadata).slice(0, 160)}` : ''}</p>
              </div>
              <time className="text-[11px] text-muted" dateTime={event.timestamp}>{event.timestamp ? new Date(event.timestamp).toLocaleString() : ''}</time>
            </li>
          ))}
        </ul>
      )}
      {totalPages > 1 && (
        <div className="mt-4 flex items-center justify-between border-t border-line pt-3 text-xs text-muted">
          <Button type="button" size="sm" variant="secondary" onClick={() => setPage((value) => Math.max(1, value - 1))} disabled={page <= 1}>Previous</Button>
          <span>Page {page} of {totalPages}</span>
          <Button type="button" size="sm" variant="secondary" onClick={() => setPage((value) => value + 1)} disabled={data?.meta?.has_next === false || page >= totalPages}>Next</Button>
        </div>
      )}
    </Card>
  );
}

export { StatusBadge };
