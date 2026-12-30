'use client';

import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useState } from 'react';
import { Bell, CheckCheck, ExternalLink, Trash2 } from 'lucide-react';
import { Button } from '@/components/ui';
import { cn } from '@/lib/utils';

export interface NotificationRow {
  id: string;
  title: string;
  body: string;
  type: string;
  kind?: string | null;
  link: string | null;
  readAt: string | null;
  createdAt: string;
}

const TYPE_STYLES: Record<string, string> = {
  SUCCESS: 'border-brand/30 bg-brand-soft text-brand',
  WARNING: 'border-warning/30 bg-warning/10 text-warning',
  ERROR: 'border-danger/30 bg-danger/10 text-danger',
  INFO: 'border-info/30 bg-info/10 text-info',
};

export function NotificationsClient({ items }: { items: NotificationRow[] }) {
  const router = useRouter();
  const [rows, setRows] = useState(items);
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const unread = rows.filter((item) => !item.readAt).length;

  const act = async (mode: 'id' | 'all' | 'clear', id?: string) => {
    setBusy(id ?? mode);
    setError(null);
    // Optimistic update: apply the change now and roll back if the server rejects it.
    const previous = rows;
    const now = new Date().toISOString();
    if (mode === 'clear') setRows((current) => current.filter((item) => !item.readAt));
    else setRows((current) => current.map((item) => (!id || item.id === id ? { ...item, readAt: item.readAt ?? now } : item)));
    try {
      if (mode === 'clear') {
        const response = await fetch('/api/notifications', { method: 'DELETE', headers: { 'Content-Type': 'application/json' }, body: '{}' });
        const body = await response.json().catch(() => null);
        if (!response.ok || !body?.ok) throw new Error(body?.error || 'Could not clear notifications.');
      } else {
        const response = await fetch('/api/notifications', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(mode === 'all' ? { all: true } : { id }) });
        const body = await response.json().catch(() => null);
        if (!response.ok || !body?.ok) throw new Error(body?.error || 'Could not update notification.');
      }
      router.refresh();
    } catch (err) {
      setRows(previous);
      setError(err instanceof Error ? err.message : 'Notification update failed.');
    } finally {
      setBusy(null);
    }
  };

  return (
    <div>
      <div className="mb-5 flex flex-wrap items-center justify-between gap-3">
        <p className="text-xs text-muted">{unread > 0 ? `${unread} unread on this page${unread === 1 ? '' : ''}` : 'All caught up on this page.'}</p>
        <div className="flex flex-wrap gap-2">
          <Button type="button" size="sm" variant="secondary" onClick={() => void act('all')} disabled={busy !== null || unread === 0}><CheckCheck className="h-3.5 w-3.5" /> Mark all read</Button>
          <Button type="button" size="sm" variant="ghost" onClick={() => void act('clear')} disabled={busy !== null || items.every((item) => !item.readAt)}><Trash2 className="h-3.5 w-3.5" /> Clear read</Button>
        </div>
      </div>
      {error && <p className="mb-4 rounded-xl border border-danger/30 bg-danger/10 px-3.5 py-2.5 text-xs font-semibold text-danger">{error}</p>}
      <div className="space-y-3">
        {rows.map((item) => {
          const unreadItem = !item.readAt;
          return (
            <article key={item.id} className={cn('card-base flex items-start gap-3.5 p-4 sm:p-5', unreadItem && 'border-brand/35 bg-brand-soft/20')}>
              <span className={cn('mt-0.5 flex h-9 w-9 shrink-0 items-center justify-center rounded-xl border', TYPE_STYLES[item.type] ?? TYPE_STYLES.INFO)}><Bell className="h-4 w-4" /></span>
              <div className="min-w-0 flex-1">
                <div className="flex flex-wrap items-center gap-2">
                  <h2 className="text-sm font-bold text-ink">{item.title}</h2>
                  {unreadItem && <span className="h-1.5 w-1.5 rounded-full bg-brand" aria-label="Unread" />}
                </div>
                <p className="mt-1 text-xs leading-relaxed text-muted">{item.body}</p>
                <p className="mt-1.5 text-[10px] text-muted">{new Date(item.createdAt).toLocaleString('en-GB')}</p>
                <div className="mt-2.5 flex flex-wrap gap-2">
                  {item.link && <Link href={item.link} className="inline-flex items-center gap-1 text-[11px] font-bold text-brand hover:underline">Open <ExternalLink className="h-3 w-3" /></Link>}
                  {unreadItem && <button type="button" onClick={() => void act('id', item.id)} disabled={busy !== null} className="text-[11px] font-bold text-muted hover:text-ink disabled:opacity-50">Mark as read</button>}
                </div>
              </div>
            </article>
          );
        })}
        {rows.length === 0 && <div className="card-base p-10 text-center text-sm text-muted">No notifications yet. Order updates, payment confirmations and support replies appear here.</div>}
      </div>
    </div>
  );
}
