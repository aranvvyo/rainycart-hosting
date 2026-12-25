'use client';

import { useRouter } from 'next/navigation';
import { useState } from 'react';
import { CheckCircle2, Loader2, XCircle } from 'lucide-react';
import { Button } from '@/components/ui';
import { cn } from '@/lib/utils';

export async function adminApi<T = unknown>(path: string, method: 'POST' | 'PATCH' | 'DELETE' | 'GET' = 'POST', body?: unknown): Promise<T> {
  const response = await fetch(`/api/admin/${path}`, {
    method,
    headers: body !== undefined ? { 'Content-Type': 'application/json' } : undefined,
    body: body !== undefined ? JSON.stringify(body) : undefined,
  });
  const data = await response.json().catch(() => null);
  if (!response.ok || !data?.ok) throw new Error(data?.error || 'The admin request failed.');
  return data.data as T;
}

export function Feedback({ message }: { message: { ok: boolean; text: string } | null }) {
  if (!message) return null;
  return (
    <p className={cn('mt-3 flex items-start gap-2 rounded-xl border px-3.5 py-2.5 text-xs font-semibold leading-relaxed', message.ok ? 'border-brand/30 bg-brand-soft text-brand' : 'border-danger/30 bg-danger/10 text-danger')} role="status">
      {message.ok ? <CheckCircle2 className="mt-0.5 h-3.5 w-3.5 shrink-0" /> : <XCircle className="mt-0.5 h-3.5 w-3.5 shrink-0" />}
      <span className="break-words">{message.text}</span>
    </p>
  );
}

export function useAdminAction() {
  const router = useRouter();
  const [busy, setBusy] = useState<string | null>(null);
  const [feedback, setFeedback] = useState<{ ok: boolean; text: string; key?: string } | null>(null);

  const run = async (key: string, fn: () => Promise<string | void>, options: { refresh?: boolean } = { refresh: true }) => {
    setBusy(key);
    setFeedback(null);
    try {
      const text = await fn();
      setFeedback({ ok: true, text: text || 'Saved.', key });
      if (options.refresh !== false) router.refresh();
    } catch (error) {
      setFeedback({ ok: false, text: error instanceof Error ? error.message : 'The action failed.', key });
    } finally {
      setBusy(null);
    }
  };

  return { busy, feedback, run, setFeedback };
}

export function ActionButton({
  onClick,
  busy,
  children,
  variant = 'secondary',
  size = 'sm',
  confirmText,
  disabled,
  className,
}: {
  onClick: () => void | Promise<void>;
  busy?: boolean;
  children: React.ReactNode;
  variant?: 'primary' | 'secondary' | 'danger' | 'ghost' | 'outline';
  size?: 'sm' | 'md' | 'lg';
  confirmText?: string;
  disabled?: boolean;
  className?: string;
}) {
  const handle = () => {
    if (busy) return;
    if (confirmText && !window.confirm(confirmText)) return;
    void onClick();
  };
  return (
    <Button type="button" variant={variant} size={size} onClick={handle} disabled={disabled || busy} className={className}>
      {busy && <Loader2 className="h-3.5 w-3.5 animate-spin" />}
      {children}
    </Button>
  );
}
