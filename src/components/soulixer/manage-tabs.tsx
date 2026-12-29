'use client';

import { useState } from 'react';
import { Database, Download, Lock, Play, Plus, RefreshCw, RotateCcw, Save, ShieldAlert, Trash2 } from 'lucide-react';
import { Badge, Button } from '@/components/ui';
import { Card, ConfirmDialog, EmptyLine, ErrorAlert, Feedback, Labeled, LoadingBlock, formatBytes, soulixerCall, useLoad } from '@/components/soulixer/ui';
import { NATIVE_SUBUSER_PERMISSIONS } from '@/lib/soulixer-validation';

function useRunner() {
  const [busy, setBusy] = useState<string | null>(null);
  const [feedback, setFeedback] = useState<{ ok: boolean; text: string } | null>(null);
  const run = async (key: string, action: () => Promise<string | void>, after?: () => void) => {
    setBusy(key);
    setFeedback(null);
    try {
      const text = await action();
      setFeedback({ ok: true, text: text || 'Done.' });
      after?.();
    } catch (err) {
      setFeedback({ ok: false, text: err instanceof Error ? err.message : 'The action failed.' });
    } finally {
      setBusy(null);
    }
  };
  return { busy, feedback, run, setFeedback };
}

/* -------------------------------- Database ------------------------------- */

interface DatabaseRow {
  id: string;
  database: string;
  username: string;
  host: string;
}

export function DatabaseTab({ serviceId, canAdmin }: { serviceId: number; canAdmin: boolean }) {
  const { data, error, loading, reload } = useLoad<DatabaseRow[]>(() => soulixerCall<DatabaseRow[]>(`/services/${serviceId}/databases`), [serviceId]);
  const { busy, feedback, run } = useRunner();
  const [form, setForm] = useState({ database: '', remote: '%' });
  const [revealed, setRevealed] = useState<Record<string, string> | null>(null);
  const [confirm, setConfirm] = useState<{ kind: 'reveal' } | { kind: 'rotate' | 'delete'; row: DatabaseRow } | null>(null);

  return (
    <div className="space-y-4">
      <Card title="Databases" description="Create databases for this server. Customers never see database passwords." actions={<Button type="button" size="sm" variant="secondary" onClick={reload}><RefreshCw className="h-3.5 w-3.5" aria-hidden="true" /> Refresh</Button>}>
        {loading && !data ? <LoadingBlock /> : error ? <ErrorAlert message={error} onRetry={reload} /> : !data || data.length === 0 ? <EmptyLine>No databases exist for this service yet.</EmptyLine> : (
          <div className="overflow-x-auto">
            <table className="w-full min-w-[560px] text-left text-xs">
              <thead><tr className="border-b border-line text-[10px] font-bold uppercase tracking-wider text-muted"><th className="py-2 pr-3">Database</th><th className="py-2 pr-3">Username</th><th className="py-2 pr-3">Host</th><th className="py-2 pr-3">Password</th>{canAdmin && <th className="py-2 text-right">Admin actions</th>}</tr></thead>
              <tbody className="divide-y divide-line">
                {data.map((row) => (
                  <tr key={row.id}>
                    <td className="py-2.5 pr-3 font-mono font-semibold text-ink">{row.database}</td>
                    <td className="py-2.5 pr-3 font-mono text-muted">{row.username}</td>
                    <td className="py-2.5 pr-3 font-mono text-muted">{row.host}</td>
                    <td className="py-2.5 pr-3 font-mono text-ink">{revealed?.[row.id] ? revealed[row.id] : <span className="text-muted">Hidden</span>}</td>
                    {canAdmin && (
                      <td className="py-2.5 text-right">
                        <div className="inline-flex flex-wrap justify-end gap-1.5">
                          <Button type="button" size="sm" variant="secondary" onClick={() => setConfirm({ kind: 'rotate', row })} disabled={busy !== null}><RotateCcw className="h-3 w-3" aria-hidden="true" /> Rotate</Button>
                          <Button type="button" size="sm" variant="danger" onClick={() => setConfirm({ kind: 'delete', row })} disabled={busy !== null}><Trash2 className="h-3 w-3" aria-hidden="true" /> Delete</Button>
                        </div>
                      </td>
                    )}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
        {canAdmin && (
          <div className="mt-4 flex flex-wrap items-center gap-2 border-t border-line pt-4">
            <Button type="button" size="sm" variant={revealed ? 'secondary' : 'outline'} onClick={() => setConfirm({ kind: 'reveal' })} disabled={busy !== null}>
              <ShieldAlert className="h-3.5 w-3.5" aria-hidden="true" /> {revealed ? 'Hide passwords' : 'Reveal database passwords'}
            </Button>
            <span className="text-[11px] text-muted">Every reveal is written to the audit log.</span>
          </div>
        )}
      </Card>

      <Card title="Create database" description="Letters, numbers, hyphens and underscores only (up to 48 characters).">
        <form
          className="grid gap-3 sm:grid-cols-[1fr_180px_auto] sm:items-end"
          onSubmit={(event) => {
            event.preventDefault();
            void run('create', async () => {
              await soulixerCall(`/services/${serviceId}/databases/create`, 'POST', { database: form.database.trim(), remote: form.remote.trim() || null });
              setForm({ database: '', remote: '%' });
              reload();
              return 'Database creation requested. Refresh the list in a moment.';
            });
          }}
        >
          <Labeled label="Database name" htmlFor="db-name"><input id="db-name" className="input-base h-10 text-sm" value={form.database} onChange={(event) => setForm({ ...form, database: event.target.value })} placeholder="community" maxLength={48} required /></Labeled>
          <Labeled label="Allowed host" htmlFor="db-remote"><input id="db-remote" className="input-base h-10 text-sm" value={form.remote} onChange={(event) => setForm({ ...form, remote: event.target.value })} placeholder="%" maxLength={191} /></Labeled>
          <Button type="submit" size="md" disabled={busy !== null || !form.database.trim()}>{busy === 'create' ? 'Creating…' : 'Create database'}</Button>
        </form>
      </Card>

      <Feedback message={feedback} />

      {confirm?.kind === 'reveal' && (
        <ConfirmDialog
          title="Reveal database passwords"
          message={<p>This shows every database password for this service in your browser and writes an audit log entry. Make sure nobody else can see your screen.</p>}
          confirmLabel="Reveal passwords"
          busy={busy === 'reveal'}
          onClose={() => setConfirm(null)}
          onConfirm={() => {
            void run('reveal', async () => {
              const result = await soulixerCall<{ databases: Array<DatabaseRow & { password?: string }> }>(`/services/${serviceId}/databases/reveal`, 'POST', { confirmation: 'CONFIRM' });
              setRevealed(Object.fromEntries((result.databases ?? []).map((row) => [row.id, row.password ?? ''])));
              setConfirm(null);
              return 'Passwords revealed. The reveal was audit-logged.';
            });
          }}
        />
      )}
      {confirm && confirm.kind !== 'reveal' && (
        <ConfirmDialog
          title={confirm.kind === 'rotate' ? 'Rotate database password' : 'Delete database'}
          message={<p>{confirm.kind === 'rotate' ? 'Rotate the password for' : 'Delete'} <span className="font-mono font-bold text-ink">{confirm.row.database}</span>? {confirm.kind === 'rotate' ? 'Applications using the old password will stop connecting.' : 'All data in this database will be removed.'}</p>}
          confirmLabel={confirm.kind === 'rotate' ? 'Rotate password' : 'Delete database'}
          busy={busy === confirm.kind}
          onClose={() => setConfirm(null)}
          onConfirm={() => {
            const target = confirm.row;
            const kind = confirm.kind;
            void run(kind, async () => {
              await soulixerCall(`/services/${serviceId}/databases/${kind}`, 'POST', { id: target.id, confirmation: 'CONFIRM' });
              setConfirm(null);
              setRevealed(null);
              reload();
              return kind === 'rotate' ? 'Database password rotated.' : 'Database deleted.';
            });
          }}
        />
      )}
    </div>
  );
}

/* -------------------------------- Schedule ------------------------------- */

interface ScheduleTask { id?: number; action?: string; payload?: string | null; time_offset?: number }
interface Schedule { id: number; name: string; minute: string; hour: string; day_of_week: string; is_active: boolean; tasks?: ScheduleTask[] }

export function ScheduleTab({ serviceId }: { serviceId: number }) {
  const { data, error, loading, reload } = useLoad<Schedule[]>(() => soulixerCall<Schedule[]>(`/services/${serviceId}/schedules`), [serviceId]);
  const { busy, feedback, run } = useRunner();
  const [form, setForm] = useState({ name: '', minute: '0', hour: '6', day_of_week: '*', enabled: true, only_when_online: false });
  const [taskDraft, setTaskDraft] = useState<Record<number, { action: 'command' | 'power' | 'backup'; payload: string; time_offset: string }>>({});
  const [confirmDelete, setConfirmDelete] = useState<{ kind: 'schedule'; schedule: Schedule } | { kind: 'task'; schedule: Schedule; taskId: number } | null>(null);

  const draftFor = (id: number) => taskDraft[id] ?? { action: 'power' as const, payload: 'restart', time_offset: '0' };

  return (
    <div className="space-y-4">
      <Feedback message={feedback} />
      <Card title="Create schedule" description="Use cron values such as minute 0, hour 6, day of week * for a daily restart at 06:00.">
        <form
          className="grid gap-3 sm:grid-cols-4 lg:grid-cols-6"
          onSubmit={(event) => {
            event.preventDefault();
            void run('create', async () => {
              await soulixerCall(`/services/${serviceId}/schedules/create`, 'POST', {
                name: form.name.trim(), minute: form.minute.trim(), hour: form.hour.trim(), day_of_week: form.day_of_week.trim(), day_of_month: '*', month: '*', enabled: form.enabled, only_when_online: form.only_when_online,
              });
              setForm({ name: '', minute: '0', hour: '6', day_of_week: '*', enabled: true, only_when_online: false });
              reload();
              return 'Schedule created.';
            });
          }}
        >
          <Labeled label="Name" htmlFor="sch-name" className="sm:col-span-2"><input id="sch-name" className="input-base h-10 text-sm" value={form.name} onChange={(event) => setForm({ ...form, name: event.target.value })} placeholder="Daily restart" maxLength={100} required /></Labeled>
          <Labeled label="Minute" htmlFor="sch-minute"><input id="sch-minute" className="input-base h-10 font-mono text-sm" value={form.minute} onChange={(event) => setForm({ ...form, minute: event.target.value })} required /></Labeled>
          <Labeled label="Hour" htmlFor="sch-hour"><input id="sch-hour" className="input-base h-10 font-mono text-sm" value={form.hour} onChange={(event) => setForm({ ...form, hour: event.target.value })} required /></Labeled>
          <Labeled label="Day of week" htmlFor="sch-dow"><input id="sch-dow" className="input-base h-10 font-mono text-sm" value={form.day_of_week} onChange={(event) => setForm({ ...form, day_of_week: event.target.value })} required /></Labeled>
          <div className="flex flex-col justify-end gap-1 pb-1 text-[11px] font-bold text-ink">
            <label className="flex items-center gap-2"><input type="checkbox" checked={form.enabled} onChange={(event) => setForm({ ...form, enabled: event.target.checked })} className="h-4 w-4 accent-[var(--brand)]" /> Enabled</label>
            <label className="flex items-center gap-2"><input type="checkbox" checked={form.only_when_online} onChange={(event) => setForm({ ...form, only_when_online: event.target.checked })} className="h-4 w-4 accent-[var(--brand)]" /> Only when online</label>
          </div>
          <div className="sm:col-span-4 lg:col-span-6"><Button type="submit" size="md" disabled={busy !== null || !form.name.trim()}><Plus className="h-4 w-4" aria-hidden="true" /> {busy === 'create' ? 'Creating…' : 'Create schedule'}</Button></div>
        </form>
      </Card>

      <Card title="Schedules" actions={<Button type="button" size="sm" variant="secondary" onClick={reload}><RefreshCw className="h-3.5 w-3.5" aria-hidden="true" /> Refresh</Button>}>
        {loading && !data ? <LoadingBlock /> : error ? <ErrorAlert message={error} onRetry={reload} /> : !data || data.length === 0 ? <EmptyLine>No schedules exist yet.</EmptyLine> : (
          <div className="space-y-4">
            {data.map((schedule) => {
              const draft = draftFor(schedule.id);
              return (
                <div key={schedule.id} className="rounded-xl border border-line bg-elevated/30 p-4">
                  <div className="flex flex-wrap items-start justify-between gap-3">
                    <div>
                      <p className="flex items-center gap-2 text-sm font-bold text-ink">{schedule.name} <Badge variant={schedule.is_active ? 'success' : 'neutral'}>{schedule.is_active ? 'Active' : 'Paused'}</Badge></p>
                      <p className="mt-1 font-mono text-[11px] text-muted">minute {schedule.minute} · hour {schedule.hour} · weekday {schedule.day_of_week}</p>
                    </div>
                    <div className="flex flex-wrap gap-2">
                      <Button type="button" size="sm" variant="secondary" onClick={() => void run(`exec:${schedule.id}`, async () => { await soulixerCall(`/services/${serviceId}/schedules/execute`, 'POST', { id: schedule.id }); return `Schedule ${schedule.name} started.`; })} disabled={busy !== null}><Play className="h-3.5 w-3.5" aria-hidden="true" /> Run now</Button>
                      <Button type="button" size="sm" variant="danger" onClick={() => setConfirmDelete({ kind: 'schedule', schedule })} disabled={busy !== null}><Trash2 className="h-3.5 w-3.5" aria-hidden="true" /> Delete</Button>
                    </div>
                  </div>
                  <div className="mt-3 border-t border-line pt-3">
                    <p className="text-[11px] font-bold uppercase tracking-wider text-muted">Tasks</p>
                    {!schedule.tasks || schedule.tasks.length === 0 ? <p className="mt-1.5 text-xs text-muted">No tasks on this schedule.</p> : (
                      <ul className="mt-2 space-y-1.5">
                        {schedule.tasks.map((task, index) => {
                          const taskId = Number(task.id ?? 0);
                          return (
                            <li key={taskId || index} className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-line bg-card px-3 py-2 text-xs">
                              <span className="text-ink"><Badge variant="outline">{task.action ?? 'task'}</Badge> <span className="ml-1 font-mono text-muted">{task.payload ?? ''}</span> <span className="ml-1 text-muted">+{task.time_offset ?? 0}s</span></span>
                              {taskId > 0 && <Button type="button" size="sm" variant="ghost" onClick={() => setConfirmDelete({ kind: 'task', schedule, taskId })} disabled={busy !== null}><Trash2 className="h-3.5 w-3.5" aria-hidden="true" /> Remove</Button>}
                            </li>
                          );
                        })}
                      </ul>
                    )}
                    <form
                      className="mt-3 grid gap-2 sm:grid-cols-[120px_1fr_100px_auto] sm:items-end"
                      onSubmit={(event) => {
                        event.preventDefault();
                        void run(`task:${schedule.id}`, async () => {
                          await soulixerCall(`/services/${serviceId}/schedules/tasks/create`, 'POST', { id: schedule.id, action: draft.action, payload: draft.payload.trim() || null, time_offset: Number(draft.time_offset) || 0, continue_on_failure: false });
                          setTaskDraft((current) => ({ ...current, [schedule.id]: { ...draft, payload: draft.action === 'power' ? 'restart' : '' } }));
                          reload();
                          return 'Task added to the schedule.';
                        });
                      }}
                    >
                      <Labeled label="Task type" htmlFor={`task-action-${schedule.id}`}>
                        <select id={`task-action-${schedule.id}`} className="input-base h-9 text-xs" value={draft.action} onChange={(event) => { const action = event.target.value as 'command' | 'power' | 'backup'; setTaskDraft((current) => ({ ...current, [schedule.id]: { ...draft, action, payload: action === 'power' ? 'restart' : '' } })); }}>
                          <option value="power">Power</option><option value="command">Command</option><option value="backup">Backup</option>
                        </select>
                      </Labeled>
                      <Labeled label="Payload" htmlFor={`task-payload-${schedule.id}`}><input id={`task-payload-${schedule.id}`} className="input-base h-9 text-xs" value={draft.payload} onChange={(event) => setTaskDraft((current) => ({ ...current, [schedule.id]: { ...draft, payload: event.target.value } }))} placeholder={draft.action === 'power' ? 'restart' : draft.action === 'command' ? 'say hello' : 'backup name (optional)'} maxLength={2048} /></Labeled>
                      <Labeled label="Delay (s)" htmlFor={`task-offset-${schedule.id}`}><input id={`task-offset-${schedule.id}`} type="number" min={0} max={900} className="input-base h-9 text-xs" value={draft.time_offset} onChange={(event) => setTaskDraft((current) => ({ ...current, [schedule.id]: { ...draft, time_offset: event.target.value } }))} /></Labeled>
                      <Button type="submit" size="sm" variant="secondary" disabled={busy !== null}><Plus className="h-3.5 w-3.5" aria-hidden="true" /> Add task</Button>
                    </form>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </Card>

      {confirmDelete && (
        <ConfirmDialog
          title={confirmDelete.kind === 'task' ? 'Remove schedule task' : 'Delete schedule'}
          message={<p>{confirmDelete.kind === 'task' ? 'Remove this task from' : 'Delete the schedule'} <span className="font-bold text-ink">{confirmDelete.schedule.name}</span>? Its remaining tasks will stop running.</p>}
          confirmLabel={confirmDelete.kind === 'task' ? 'Remove task' : 'Delete schedule'}
          busy={busy === 'delete'}
          onClose={() => setConfirmDelete(null)}
          onConfirm={() => {
            const target = confirmDelete;
            void run('delete', async () => {
              if (target.kind === 'task') await soulixerCall(`/services/${serviceId}/schedules/tasks/delete`, 'POST', { schedule: target.schedule.id, task: target.taskId, confirmation: 'CONFIRM' });
              else await soulixerCall(`/services/${serviceId}/schedules/delete`, 'POST', { id: target.schedule.id, confirmation: 'CONFIRM' });
              setConfirmDelete(null);
              reload();
              return target.kind === 'task' ? 'Task removed.' : 'Schedule deleted.';
            });
          }}
        />
      )}
    </div>
  );
}

/* --------------------------------- Users --------------------------------- */

interface Subuser { uuid: string; email: string; permissions: string[] }

export function UsersTab({ serviceId }: { serviceId: number }) {
  const { data, error, loading, reload } = useLoad<Subuser[]>(() => soulixerCall<Subuser[]>(`/services/${serviceId}/users`), [serviceId]);
  const { busy, feedback, run, setFeedback } = useRunner();
  const [email, setEmail] = useState('');
  const [permissions, setPermissions] = useState<string[]>(['control.start', 'control.stop']);
  const [confirmRemove, setConfirmRemove] = useState<Subuser | null>(null);
  const [editing, setEditing] = useState<string | null>(null);
  const [editPermissions, setEditPermissions] = useState<string[]>([]);

  return (
    <div className="space-y-4">
      <Feedback message={feedback} />
      <Card title="Invite a server subuser" description="Subusers are native Pterodactyl subusers for this server, separate from Swappy customer accounts.">
        <form
          className="space-y-3"
          onSubmit={(event) => {
            event.preventDefault();
            if (permissions.length === 0) { setFeedback({ ok: false, text: 'Choose at least one permission or use the permission editor after inviting.' }); return; }
            void run('create', async () => {
              await soulixerCall(`/services/${serviceId}/users/create`, 'POST', { email: email.trim(), permissions });
              setEmail('');
              reload();
              return `Invitation sent to ${email.trim()}.`;
            });
          }}
        >
          <Labeled label="Email address" htmlFor="subuser-email" className="max-w-md"><input id="subuser-email" type="email" className="input-base h-10 text-sm" value={email} onChange={(event) => setEmail(event.target.value)} placeholder="helper@example.com" required maxLength={191} /></Labeled>
          <div>
            <label htmlFor="subuser-perms" className="mb-1 block text-[11px] font-bold text-ink">Permissions (hold Ctrl or Cmd to select more than one)</label>
            <select id="subuser-perms" multiple size={8} className="input-base w-full max-w-xl py-1 font-mono text-xs" value={permissions} onChange={(event) => setPermissions(Array.from(event.target.selectedOptions).map((option) => option.value))}>
              {NATIVE_SUBUSER_PERMISSIONS.map((perm) => <option key={perm} value={perm}>{perm}</option>)}
            </select>
          </div>
          <Button type="submit" size="md" disabled={busy !== null || !email.trim()}><Plus className="h-4 w-4" aria-hidden="true" /> {busy === 'create' ? 'Inviting…' : 'Invite subuser'}</Button>
        </form>
      </Card>

      <Card title="Server subusers" actions={<Button type="button" size="sm" variant="secondary" onClick={reload}><RefreshCw className="h-3.5 w-3.5" aria-hidden="true" /> Refresh</Button>}>
        {loading && !data ? <LoadingBlock /> : error ? <ErrorAlert message={error} onRetry={reload} /> : !data || data.length === 0 ? <EmptyLine>No subusers have access to this server.</EmptyLine> : (
          <ul className="divide-y divide-line">
            {data.map((subuser) => (
              <li key={subuser.uuid} className="py-3">
                <div className="flex flex-wrap items-start justify-between gap-2">
                  <div className="min-w-0">
                    <p className="break-words text-sm font-bold text-ink">{subuser.email}</p>
                    <div className="mt-1.5 flex flex-wrap gap-1">{subuser.permissions.map((perm) => <Badge key={perm} variant="outline">{perm}</Badge>)}</div>
                  </div>
                  <div className="flex flex-wrap gap-2">
                    <Button type="button" size="sm" variant="secondary" onClick={() => { setEditing(editing === subuser.uuid ? null : subuser.uuid); setEditPermissions(subuser.permissions); }} disabled={busy !== null}>Edit permissions</Button>
                    <Button type="button" size="sm" variant="danger" onClick={() => setConfirmRemove(subuser)} disabled={busy !== null}><Trash2 className="h-3.5 w-3.5" aria-hidden="true" /> Remove</Button>
                  </div>
                </div>
                {editing === subuser.uuid && (
                  <div className="mt-3 rounded-xl border border-line bg-elevated/30 p-3">
                    <label htmlFor={`edit-perms-${subuser.uuid}`} className="mb-1 block text-[11px] font-bold text-ink">Permissions for {subuser.email}</label>
                    <select id={`edit-perms-${subuser.uuid}`} multiple size={8} className="input-base w-full max-w-xl py-1 font-mono text-xs" value={editPermissions} onChange={(event) => setEditPermissions(Array.from(event.target.selectedOptions).map((option) => option.value))}>
                      {NATIVE_SUBUSER_PERMISSIONS.map((perm) => <option key={perm} value={perm}>{perm}</option>)}
                    </select>
                    <div className="mt-2 flex gap-2">
                      <Button type="button" size="sm" onClick={() => void run(`update:${subuser.uuid}`, async () => { await soulixerCall(`/services/${serviceId}/users/update`, 'POST', { uuid: subuser.uuid, permissions: editPermissions }); setEditing(null); reload(); return 'Subuser permissions updated.'; })} disabled={busy !== null}><Save className="h-3.5 w-3.5" aria-hidden="true" /> Save permissions</Button>
                      <Button type="button" size="sm" variant="secondary" onClick={() => setEditing(null)} disabled={busy !== null}>Cancel</Button>
                    </div>
                  </div>
                )}
              </li>
            ))}
          </ul>
        )}
      </Card>

      {confirmRemove && (
        <ConfirmDialog
          title="Remove subuser"
          message={<p>Remove <span className="font-bold text-ink">{confirmRemove.email}</span> from this server? They will lose all access immediately.</p>}
          confirmLabel="Remove subuser"
          busy={busy === 'delete'}
          onClose={() => setConfirmRemove(null)}
          onConfirm={() => {
            const target = confirmRemove;
            void run('delete', async () => {
              await soulixerCall(`/services/${serviceId}/users/delete`, 'POST', { uuid: target.uuid, confirmation: 'CONFIRM' });
              setConfirmRemove(null);
              reload();
              return 'Subuser removed.';
            });
          }}
        />
      )}
    </div>
  );
}

/* -------------------------------- Backups -------------------------------- */

interface Backup { uuid: string; name: string; is_successful: boolean; bytes?: number; is_locked?: boolean }
interface BackupList { items: Backup[]; meta?: { current_page?: number; total_pages?: number; has_next?: boolean } | null }

export function BackupsTab({ serviceId, canAdmin }: { serviceId: number; canAdmin: boolean }) {
  const [page, setPage] = useState(1);
  const { data, error, loading, reload } = useLoad<BackupList>(() => soulixerCall<BackupList>(`/services/${serviceId}/backups?page=${page}`), [serviceId, page]);
  const { busy, feedback, run } = useRunner();
  const [form, setForm] = useState({ name: '', ignored_files: '' });
  const [confirm, setConfirm] = useState<{ kind: 'delete' | 'restore'; backup: Backup } | null>(null);
  const backups = data?.items ?? [];
  const totalPages = data?.meta?.total_pages ?? data?.meta?.current_page ?? 1;

  return (
    <div className="space-y-4">
      <Feedback message={feedback} />
      <Card title="Create backup" description="Starts a backup. Refresh the list to see when it completes.">
        <form
          className="grid gap-3 sm:grid-cols-[1fr_1fr_auto] sm:items-end"
          onSubmit={(event) => {
            event.preventDefault();
            void run('create', async () => {
              await soulixerCall(`/services/${serviceId}/backups/create`, 'POST', { name: form.name.trim() || null, ignored_files: form.ignored_files.trim() || null });
              setForm({ name: '', ignored_files: '' });
              reload();
              return 'Backup started. Refresh the list in a moment.';
            });
          }}
        >
          <Labeled label="Backup name (optional)" htmlFor="backup-name"><input id="backup-name" className="input-base h-10 text-sm" value={form.name} onChange={(event) => setForm({ ...form, name: event.target.value })} placeholder="Before update" maxLength={191} /></Labeled>
          <Labeled label="Ignored files (optional)" htmlFor="backup-ignored"><input id="backup-ignored" className="input-base h-10 text-sm" value={form.ignored_files} onChange={(event) => setForm({ ...form, ignored_files: event.target.value })} placeholder="cache,logs" maxLength={10_000} /></Labeled>
          <Button type="submit" size="md" disabled={busy !== null}>{busy === 'create' ? 'Starting…' : 'Create backup'}</Button>
        </form>
      </Card>

      <Card title="Backups" actions={<Button type="button" size="sm" variant="secondary" onClick={reload}><RefreshCw className="h-3.5 w-3.5" aria-hidden="true" /> Refresh</Button>}>
        {loading && !data ? <LoadingBlock /> : error ? <ErrorAlert message={error} onRetry={reload} /> : backups.length === 0 ? <EmptyLine>No backups exist for this service yet.</EmptyLine> : (
          <ul className="divide-y divide-line">
            {backups.map((backup) => (
              <li key={backup.uuid} className="flex flex-wrap items-center justify-between gap-3 py-3">
                <div className="min-w-0">
                  <p className="flex flex-wrap items-center gap-2 text-sm font-bold text-ink">{backup.name || backup.uuid} <Badge variant={backup.is_successful ? 'success' : 'warning'}>{backup.is_successful ? 'Successful' : 'Incomplete'}</Badge>{backup.is_locked && <Badge variant="info"><Lock className="h-3 w-3" aria-hidden="true" /> Locked</Badge>}</p>
                  <p className="mt-0.5 text-[11px] text-muted">{backup.bytes !== undefined ? formatBytes(backup.bytes) : 'Size unknown'} · <span className="font-mono">{backup.uuid}</span></p>
                </div>
                <div className="flex flex-wrap gap-2">
                  <Button type="button" size="sm" variant="secondary" onClick={() => void run(`lock:${backup.uuid}`, async () => { await soulixerCall(`/services/${serviceId}/backups/lock`, 'POST', { uuid: backup.uuid }); reload(); return 'Backup lock toggled.'; })} disabled={busy !== null}><Lock className="h-3.5 w-3.5" aria-hidden="true" /> Lock</Button>
                  <Button type="button" size="sm" variant="secondary" onClick={() => void run(`download:${backup.uuid}`, async () => { const result = await soulixerCall<{ url: string }>(`/services/${serviceId}/backups/download`, 'POST', { uuid: backup.uuid }); if (!result?.url) throw new Error('A download link could not be created. Try again.'); window.open(result.url, '_blank', 'noopener,noreferrer'); return 'Signed download link opened in a new tab.'; })} disabled={busy !== null}><Download className="h-3.5 w-3.5" aria-hidden="true" /> Download</Button>
                  {canAdmin && <Button type="button" size="sm" variant="secondary" onClick={() => setConfirm({ kind: 'restore', backup })} disabled={busy !== null}><RotateCcw className="h-3.5 w-3.5" aria-hidden="true" /> Restore</Button>}
                  <Button type="button" size="sm" variant="danger" onClick={() => setConfirm({ kind: 'delete', backup })} disabled={busy !== null}><Trash2 className="h-3.5 w-3.5" aria-hidden="true" /> Delete</Button>
                </div>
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

      {confirm && (
        <ConfirmDialog
          title={confirm.kind === 'restore' ? 'Restore backup' : 'Delete backup'}
          message={<p>{confirm.kind === 'restore' ? 'Restore backup' : 'Delete backup'} <span className="font-bold text-ink">{confirm.backup.name || confirm.backup.uuid}</span>? {confirm.kind === 'restore' ? 'Current server files may be replaced. Stop the server and create a fresh backup first.' : 'The backup file will be removed permanently.'}</p>}
          confirmLabel={confirm.kind === 'restore' ? 'Restore backup' : 'Delete backup'}
          busy={busy === confirm.kind}
          onClose={() => setConfirm(null)}
          onConfirm={() => {
            const target = confirm;
            void run(target.kind, async () => {
              if (target.kind === 'restore') await soulixerCall(`/services/${serviceId}/backups/restore`, 'POST', { uuid: target.backup.uuid, truncate: false, confirmation: 'CONFIRM' });
              else await soulixerCall(`/services/${serviceId}/backups/delete`, 'POST', { uuid: target.backup.uuid, confirmation: 'CONFIRM' });
              setConfirm(null);
              reload();
              return target.kind === 'restore' ? 'Backup restore started.' : 'Backup deleted.';
            });
          }}
        />
      )}
    </div>
  );
}

/* -------------------------------- Network -------------------------------- */

interface Allocation { id: number; ip: string; port: number; is_default: boolean; notes?: string }

export function NetworkTab({ serviceId }: { serviceId: number }) {
  const { data, error, loading, reload } = useLoad<Allocation[]>(() => soulixerCall<Allocation[]>(`/services/${serviceId}/network`), [serviceId]);
  const { busy, feedback, run } = useRunner();
  const [notes, setNotes] = useState<Record<number, string>>({});
  const [confirmDelete, setConfirmDelete] = useState<Allocation | null>(null);

  return (
    <div className="space-y-4">
      <Feedback message={feedback} />
      <Card title="Network allocations" description="The primary allocation is the address shown to players and clients." actions={<><Button type="button" size="sm" variant="secondary" onClick={() => void run('create', async () => { await soulixerCall(`/services/${serviceId}/network/create`, 'POST', {}); reload(); return 'Network allocation created.'; }, reload)} disabled={busy !== null}><Plus className="h-3.5 w-3.5" aria-hidden="true" /> New allocation</Button><Button type="button" size="sm" variant="secondary" onClick={reload}><RefreshCw className="h-3.5 w-3.5" aria-hidden="true" /> Refresh</Button></>}>
        {loading && !data ? <LoadingBlock /> : error ? <ErrorAlert message={error} onRetry={reload} /> : !data || data.length === 0 ? <EmptyLine>No network allocations are assigned to this server.</EmptyLine> : (
          <ul className="divide-y divide-line">
            {data.map((row) => (
              <li key={row.id} className="flex flex-wrap items-center justify-between gap-3 py-3">
                <div className="min-w-0">
                  <p className="flex flex-wrap items-center gap-2 font-mono text-sm font-bold text-ink">{row.ip}:{row.port} {row.is_default && <Badge variant="success">Primary</Badge>}</p>
                  <form className="mt-1.5 flex flex-wrap items-center gap-2" onSubmit={(event) => { event.preventDefault(); void run(`notes:${row.id}`, async () => { await soulixerCall(`/services/${serviceId}/network/update`, 'POST', { id: row.id, notes: (notes[row.id] ?? row.notes ?? '').trim() || null }); reload(); return 'Allocation notes saved.'; }); }}>
                    <label htmlFor={`alloc-notes-${row.id}`} className="sr-only">Notes for allocation {row.id}</label>
                    <input id={`alloc-notes-${row.id}`} className="input-base h-8 max-w-xs text-xs" value={notes[row.id] ?? row.notes ?? ''} onChange={(event) => setNotes({ ...notes, [row.id]: event.target.value })} placeholder="Notes (for example Game port)" maxLength={191} />
                    <Button type="submit" size="sm" variant="secondary" disabled={busy !== null}>Save notes</Button>
                  </form>
                </div>
                <div className="flex flex-wrap gap-2">
                  {!row.is_default && <Button type="button" size="sm" variant="secondary" onClick={() => void run(`primary:${row.id}`, async () => { await soulixerCall(`/services/${serviceId}/network/primary`, 'POST', { id: row.id }); reload(); return 'Primary allocation updated.'; })} disabled={busy !== null}>Set primary</Button>}
                  <Button type="button" size="sm" variant="danger" onClick={() => setConfirmDelete(row)} disabled={busy !== null}><Trash2 className="h-3.5 w-3.5" aria-hidden="true" /> Delete</Button>
                </div>
              </li>
            ))}
          </ul>
        )}
      </Card>

      {confirmDelete && (
        <ConfirmDialog
          title="Delete network allocation"
          message={<p>Delete <span className="font-mono font-bold text-ink">{confirmDelete.ip}:{confirmDelete.port}</span> from this server? Clients using this address will no longer connect.</p>}
          confirmLabel="Delete allocation"
          busy={busy === 'delete'}
          onClose={() => setConfirmDelete(null)}
          onConfirm={() => {
            const target = confirmDelete;
            void run('delete', async () => {
              await soulixerCall(`/services/${serviceId}/network/delete`, 'POST', { id: target.id, confirmation: 'CONFIRM' });
              setConfirmDelete(null);
              reload();
              return 'Network allocation deleted.';
            });
          }}
        />
      )}
    </div>
  );
}

/* -------------------------------- Startup -------------------------------- */

interface EnvVar { key?: string; name?: string; env_variable?: string; value?: string | number | null; default_value?: string | number | null; description?: string }
interface StartupData {
  startup?: string;
  docker_image?: string;
  docker_images?: Record<string, string>;
  environment?: EnvVar[];
}
interface SoftwareData {
  available?: boolean;
  current_egg?: { id?: number; name?: string } | null;
  can_change?: boolean;
  groups?: Array<{ id?: number; name?: string; eggs?: Array<{ id?: number; name?: string }> }>;
}

export function StartupTab({ serviceId, canAdmin }: { serviceId: number; canAdmin: boolean }) {
  const startup = useLoad<StartupData>(() => soulixerCall<StartupData>(`/services/${serviceId}/startup`), [serviceId]);
  const software = useLoad<SoftwareData>(() => soulixerCall<SoftwareData>(`/services/${serviceId}/software`), [serviceId]);
  const { busy, feedback, run } = useRunner();
  const [values, setValues] = useState<Record<string, string>>({});
  const [image, setImage] = useState('');
  const [selection, setSelection] = useState({ groupId: '', eggId: '' });
  const [confirm, setConfirm] = useState<{ kind: 'software' } | { kind: 'reinstall' } | null>(null);

  const env = startup.data?.environment ?? [];
  const images = startup.data?.docker_images ?? {};
  const groups = (software.data?.groups ?? []).filter((group) => group && group.id && group.eggs && group.eggs.length > 0);
  const selectedGroup = groups.find((group) => String(group.id) === selection.groupId) ?? groups[0];
  const selectedEgg = selectedGroup?.eggs?.find((egg) => String(egg.id) === selection.eggId) ?? selectedGroup?.eggs?.[0];
  const canChange = Boolean(software.data?.available !== false && software.data?.can_change);

  return (
    <div className="space-y-4">
      <Feedback message={feedback} />
      <Card title="Startup command" description="Read-only startup command for this server.">
        {startup.loading && !startup.data ? <LoadingBlock /> : startup.error ? <ErrorAlert message={startup.error} onRetry={startup.reload} /> : (
          <pre className="overflow-x-auto rounded-xl border border-line bg-elevated/40 p-3 font-mono text-xs text-ink">{startup.data?.startup || 'No startup command reported.'}</pre>
        )}
      </Card>

      <Card title="Startup variables" description="Changes take effect the next time the server starts." actions={<Button type="button" size="sm" variant="secondary" onClick={startup.reload}><RefreshCw className="h-3.5 w-3.5" aria-hidden="true" /> Refresh</Button>}>
        {startup.loading && !startup.data ? <LoadingBlock /> : startup.error ? <ErrorAlert message={startup.error} onRetry={startup.reload} /> : env.length === 0 ? <EmptyLine>This server has no editable startup variables.</EmptyLine> : (
          <div className="space-y-3">
            {env.map((variable, index) => {
              const key = String(variable.key ?? variable.name ?? variable.env_variable ?? `VAR_${index}`);
              const rawValue = variable.value ?? variable.default_value;
              const original = rawValue === null || rawValue === undefined ? '' : String(rawValue);
              return (
                <form key={key} className="grid gap-2 sm:grid-cols-[1fr_1.4fr_auto] sm:items-end" onSubmit={(event) => { event.preventDefault(); void run(`var:${key}`, async () => { await soulixerCall(`/services/${serviceId}/startup/variable`, 'PUT', { key, value: values[key] ?? original }); startup.reload(); return `${key} saved. Start the server to apply it.`; }); }}>
                  <div><label htmlFor={`var-key-${key}`} className="mb-1 block text-[11px] font-bold text-ink">{key}</label>{variable.description && <p className="text-[11px] text-muted">{String(variable.description)}</p>}</div>
                  <div><label htmlFor={`var-val-${key}`} className="sr-only">Value for {key}</label><input id={`var-val-${key}`} className="input-base h-9 font-mono text-xs" value={values[key] ?? original} onChange={(event) => setValues({ ...values, [key]: event.target.value })} maxLength={10_000} /></div>
                  <Button type="submit" size="sm" variant="secondary" disabled={busy !== null}><Save className="h-3.5 w-3.5" aria-hidden="true" /> Save</Button>
                </form>
              );
            })}
          </div>
        )}
      </Card>

      <Card title="Docker image">
        {Object.keys(images).length > 0 ? (
          <form className="flex flex-wrap items-end gap-2" onSubmit={(event) => { event.preventDefault(); const value = image || startup.data?.docker_image || ''; if (!value) return; void run('image', async () => { await soulixerCall(`/services/${serviceId}/startup/image`, 'PUT', { image: value }); startup.reload(); return 'Docker image updated. Restart the server to use it.'; }); }}>
            <Labeled label="Image" htmlFor="startup-image" className="min-w-[240px] flex-1">
              <select id="startup-image" className="input-base h-10 text-xs" value={image || startup.data?.docker_image || ''} onChange={(event) => setImage(event.target.value)}>
                {!Object.values(images).includes(startup.data?.docker_image ?? '') && <option value={startup.data?.docker_image ?? ''}>{startup.data?.docker_image ?? 'Current image'}</option>}
                {Object.entries(images).map(([label, value]) => <option key={value} value={value}>{label} — {value}</option>)}
              </select>
            </Labeled>
            <Button type="submit" size="md" disabled={busy !== null}><Save className="h-4 w-4" aria-hidden="true" /> Save image</Button>
          </form>
        ) : (
          <p className="font-mono text-xs text-muted">Current image: {startup.data?.docker_image || 'Unknown'}. No alternative images are listed for this server.</p>
        )}
      </Card>

      <Card title="Software" description="Change the server egg. The server must be offline. This does not reinstall the server unless an administrator chooses reinstall.">
        {software.loading && !software.data ? <LoadingBlock /> : software.error ? <ErrorAlert message={software.error} onRetry={software.reload} /> : !software.data?.available ? (
          <EmptyLine>The native software changer is not available for this service. Current egg: {software.data?.current_egg?.name ?? 'Unknown'}.</EmptyLine>
        ) : (
          <div className="space-y-3">
            <p className="text-xs text-muted">Current egg: <span className="font-bold text-ink">{software.data.current_egg?.name ?? 'Unknown'}</span></p>
            {canChange && groups.length > 0 ? (
              <form className="grid gap-3 sm:grid-cols-[1fr_1fr_auto] sm:items-end" onSubmit={(event) => { event.preventDefault(); if (selectedGroup && selectedEgg) setConfirm({ kind: 'software' }); }}>
                <Labeled label="Software group" htmlFor="software-group">
                  <select id="software-group" className="input-base h-10 text-xs" value={selection.groupId || String(selectedGroup?.id ?? '')} onChange={(event) => setSelection({ groupId: event.target.value, eggId: '' })}>
                    {groups.map((group) => <option key={group.id} value={group.id}>{group.name ?? `Group ${group.id}`}</option>)}
                  </select>
                </Labeled>
                <Labeled label="Egg / software" htmlFor="software-egg">
                  <select id="software-egg" className="input-base h-10 text-xs" value={selection.eggId || String(selectedEgg?.id ?? '')} onChange={(event) => setSelection({ ...selection, groupId: selection.groupId || String(selectedGroup?.id ?? ''), eggId: event.target.value })}>
                    {(selectedGroup?.eggs ?? []).map((egg) => <option key={egg.id} value={egg.id}>{egg.name ?? `Egg ${egg.id}`}</option>)}
                  </select>
                </Labeled>
                <Button type="submit" size="md" disabled={busy !== null || !selectedGroup?.id || !selectedEgg?.id}>Change software</Button>
              </form>
            ) : <EmptyLine>No other software groups are available for this server.</EmptyLine>}
          </div>
        )}
      </Card>

      {canAdmin && (
        <Card title="Administrator: reinstall server" description="Runs the current egg installer and may replace server files. Only administrators can do this.">
          <Button type="button" variant="danger" size="sm" onClick={() => setConfirm({ kind: 'reinstall' })} disabled={busy !== null}><ShieldAlert className="h-3.5 w-3.5" aria-hidden="true" /> Reinstall server</Button>
        </Card>
      )}

      {confirm?.kind === 'reinstall' && (
        <ConfirmDialog
          title="Reinstall server"
          message={<p>Reinstall this server now? The installer may replace files. Create a backup before you continue.</p>}
          confirmLabel="Reinstall server"
          busy={busy === 'reinstall'}
          onClose={() => setConfirm(null)}
          onConfirm={() => {
            void run('reinstall', async () => {
              await soulixerCall(`/services/${serviceId}/settings/reinstall`, 'POST', { confirmation: 'CONFIRM' });
              setConfirm(null);
              return 'Reinstall started.';
            });
          }}
        />
      )}

      {confirm?.kind === 'software' && selectedGroup && selectedEgg && (
        <ConfirmDialog
          title="Change server software"
          message={<p>Change the software to <span className="font-bold text-ink">{selectedEgg.name}</span> (group {selectedGroup.name})? The server must be offline. Stop the server first, then start it after the change.</p>}
          confirmLabel="Change software"
          busy={busy === 'software'}
          onClose={() => setConfirm(null)}
          onConfirm={() => {
            void run('software', async () => {
              const result = await soulixerCall<{ applied?: boolean; warning?: string | null }>(`/services/${serviceId}/software/change`, 'POST', {
                group_id: Number(selectedGroup.id),
                egg_id: Number(selectedEgg.id),
                expected_egg_id: Number(software.data?.current_egg?.id ?? 0),
                request_id: typeof crypto !== 'undefined' && 'randomUUID' in crypto ? crypto.randomUUID() : `${Date.now()}-${Math.random().toString(36).slice(2)}`,
                keep_variables: true,
                reinstall: false,
                confirmation: 'CONFIRM',
              });
              setConfirm(null);
              software.reload();
              return result?.warning ? `Software change requested. ${result.warning}` : 'Software change requested.';
            });
          }}
        />
      )}
    </div>
  );
}
