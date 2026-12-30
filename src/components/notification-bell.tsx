'use client';

import Link from 'next/link';
import { useCallback, useEffect, useRef, useState } from 'react';
import { Bell, CheckCheck, ExternalLink, RefreshCw } from 'lucide-react';
import { cn } from '@/lib/utils';

interface PreviewItem {
  id: string;
  title: string;
  body: string;
  type: string;
  link: string | null;
  readAt: string | null;
  createdAt: string;
}

function relative(iso: string): string {
  const diff = Date.now() - new Date(iso).getTime();
  const minutes = Math.floor(diff / 60000);
  if (minutes < 1) return 'just now';
  if (minutes < 60) return `${minutes}m ago`;
  const hours = Math.floor(minutes / 60);
  if (hours < 24) return `${hours}h ago`;
  const days = Math.floor(hours / 24);
  if (days < 7) return `${days}d ago`;
  return new Date(iso).toLocaleDateString('en-GB');
}

/** Header notification bell: unread badge, dropdown, mark read / mark all read. Refreshes at most once a minute. */
export function NotificationBell({ href, initialUnread }: { href: string; initialUnread: number }) {
  const [open, setOpen] = useState(false);
  const [items, setItems] = useState<PreviewItem[]>([]);
  const [unread, setUnread] = useState(initialUnread);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const panelRef = useRef<HTMLDivElement>(null);

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const response = await fetch('/api/notifications?limit=6', { cache: 'no-store' });
      const body = await response.json().catch(() => null);
      if (!response.ok || !body?.ok) throw new Error(body?.error || 'Could not load notifications.');
      setItems(body.data.items as PreviewItem[]);
      setUnread(Number(body.data.unread ?? 0));
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not load notifications.');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void load();
    const timer = window.setInterval(() => {
      if (document.visibilityState === 'visible') void load();
    }, 60000);
    return () => window.clearInterval(timer);
  }, [load]);

  useEffect(() => {
    if (open) void load();
  }, [open, load]);

  useEffect(() => {
    if (!open) return;
    const onDocClick = (event: MouseEvent) => {
      if (panelRef.current && !panelRef.current.contains(event.target as Node)) setOpen(false);
    };
    const onKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape') setOpen(false);
    };
    document.addEventListener('mousedown', onDocClick);
    document.addEventListener('keydown', onKey);
    return () => {
      document.removeEventListener('mousedown', onDocClick);
      document.removeEventListener('keydown', onKey);
    };
  }, [open]);

  const markRead = async (id?: string) => {
    setBusy(id ?? 'all');
    setError(null);
    // Optimistic update: move the badge and row immediately, roll back if the server call fails.
    const previousItems = items;
    const previousUnread = unread;
    setItems((current) => current.map((item) => (!id || item.id === id ? { ...item, readAt: item.readAt ?? new Date().toISOString() } : item)));
    setUnread((current) => {
      if (!id) return 0;
      const target = previousItems.find((item) => item.id === id);
      return Math.max(0, current - (target && !target.readAt ? 1 : 0));
    });
    try {
      const response = await fetch('/api/notifications', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(id ? { id } : { all: true }),
      });
      const body = await response.json().catch(() => null);
      if (!response.ok || !body?.ok) throw new Error(body?.error || 'Could not update notifications.');
    } catch (err) {
      setItems(previousItems);
      setUnread(previousUnread);
      setError(err instanceof Error ? err.message : 'Could not update notifications.');
    } finally {
      setBusy(null);
    }
  };

  return (
    <div className="relative" ref={panelRef}>
      <button
        type="button"
        onClick={() => setOpen((value) => !value)}
        aria-label={`Notifications${unread > 0 ? `, ${unread} unread` : ''}`}
        aria-haspopup="menu"
        aria-expanded={open}
        className="relative inline-flex h-11 w-11 items-center justify-center rounded-xl border border-line bg-card text-muted transition hover:border-brand/40 hover:text-ink focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand/40"
      >
        <Bell className="h-[17px] w-[17px]" />
        {unread > 0 && (
          <span className="absolute -right-1 -top-1 flex h-5 min-w-5 items-center justify-center rounded-full border-2 border-bg bg-brand px-1 text-[9px] font-extrabold text-brand-ink">
            {unread > 99 ? '99+' : unread}
          </span>
        )}
      </button>

      {open && (
        <div role="menu" aria-label="Notifications" className="absolute right-0 z-50 mt-2 w-[min(92vw,380px)] origin-top-right animate-fade-up overflow-hidden rounded-2xl border border-line bg-card shadow-lift">
          <div className="flex items-center justify-between gap-2 border-b border-line px-4 py-3">
            <div>
              <p className="font-display text-sm font-bold text-ink">Notifications</p>
              <p className="mt-0.5 text-[11px] text-muted">{unread > 0 ? `${unread} unread` : 'All caught up'}</p>
            </div>
            <div className="flex items-center gap-1.5">
              <button
                type="button"
                onClick={() => void load()}
                aria-label="Refresh notifications"
                disabled={loading}
                className="inline-flex h-9 w-9 items-center justify-center rounded-lg border border-line text-muted transition hover:border-brand/40 hover:text-ink disabled:opacity-50"
              >
                <RefreshCw className={cn('h-3.5 w-3.5', loading && 'animate-spin')} />
              </button>
              <button
                type="button"
                onClick={() => void markRead()}
                disabled={busy !== null || unread === 0}
                className="inline-flex min-h-[36px] items-center gap-1 rounded-lg border border-line px-2.5 text-[11px] font-bold text-muted transition hover:border-brand/40 hover:text-ink disabled:opacity-50"
              >
                <CheckCheck className="h-3.5 w-3.5" /> Mark all read
              </button>
            </div>
          </div>

          <div className="max-h-[380px] overflow-y-auto">
            {error && <p role="alert" className="m-3 rounded-xl border border-danger/30 bg-danger/10 px-3 py-2 text-xs font-semibold text-danger">{error}</p>}
            {loading && items.length === 0 && !error && (
              <div className="space-y-2 p-4">
                <div className="h-12 animate-pulse rounded-xl bg-elevated" />
                <div className="h-12 animate-pulse rounded-xl bg-elevated" />
              </div>
            )}
            {!loading && !error && items.length === 0 && (
              <div className="px-5 py-9 text-center">
                <Bell className="mx-auto h-6 w-6 text-muted/50" />
                <p className="mt-2 text-sm font-bold text-ink">No notifications yet</p>
                <p className="mt-1 text-xs leading-relaxed text-muted">Order updates, payment confirmations and support replies appear here.</p>
              </div>
            )}
            {items.map((item) => {
              const unreadItem = !item.readAt;
              return (
                <div key={item.id} className={cn('border-b border-line px-4 py-3 last:border-0', unreadItem && 'bg-brand-soft/25')}>
                  <div className="flex items-start gap-2.5">
                    {unreadItem && <span className="mt-1.5 h-1.5 w-1.5 shrink-0 rounded-full bg-brand" aria-label="Unread" />}
                    <div className="min-w-0 flex-1">
                      <p className={cn('text-xs', unreadItem ? 'font-bold text-ink' : 'font-semibold text-muted')}>{item.title}</p>
                      <p className="mt-0.5 line-clamp-2 text-[11px] leading-relaxed text-muted">{item.body}</p>
                      <div className="mt-1.5 flex flex-wrap items-center gap-2.5 text-[10px] text-muted">
                        <span>{relative(item.createdAt)}</span>
                        {item.link && (
                          <Link href={item.link} onClick={() => { setOpen(false); if (unreadItem) void markRead(item.id); }} className="inline-flex items-center gap-1 font-bold text-brand hover:underline">
                            Open <ExternalLink className="h-3 w-3" />
                          </Link>
                        )}
                        {unreadItem && (
                          <button type="button" onClick={() => void markRead(item.id)} disabled={busy !== null} className="font-bold text-muted hover:text-ink disabled:opacity-50">
                            {busy === item.id ? 'Saving…' : 'Mark read'}
                          </button>
                        )}
                      </div>
                    </div>
                  </div>
                </div>
              );
            })}
          </div>

          <Link href={href} onClick={() => setOpen(false)} className="flex min-h-[44px] items-center justify-center border-t border-line bg-elevated/40 text-xs font-bold text-brand transition hover:bg-elevated">
            View all notifications
          </Link>
        </div>
      )}
    </div>
  );
}
