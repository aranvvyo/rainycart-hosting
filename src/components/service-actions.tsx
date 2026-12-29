'use client';

import { useRouter } from 'next/navigation';
import { useState } from 'react';
import { Check, Copy, Loader2, RefreshCw, RotateCcw, XCircle } from 'lucide-react';
import { Button } from '@/components/ui';
import { cn } from '@/lib/utils';

async function postAction(serviceId: string, action: string, body: Record<string, unknown> = {}) {
  const response = await fetch(`/api/services/${serviceId}/${action}`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
  });
  const data = await response.json().catch(() => null);
  if (!response.ok || !data?.ok) throw new Error(data?.error || 'The action could not be completed.');
  return data.data;
}

export function RenewButton({ serviceId, className, size = 'sm', variant = 'primary', label = 'Renew with wallet' }: { serviceId: string; className?: string; size?: 'sm' | 'md' | 'lg'; variant?: 'primary' | 'secondary' | 'outline'; label?: string }) {
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  const [result, setResult] = useState<{ ok: boolean; text: string } | null>(null);

  const renew = async () => {
    if (busy) return;
    setBusy(true);
    setResult(null);
    try {
      const data = await postAction(serviceId, 'renew', { method: 'wallet' });
      setResult({ ok: true, text: data.warning || `Renewed. Invoice ${data.invoiceNumber} is paid.` });
      router.refresh();
    } catch (error) {
      setResult({ ok: false, text: error instanceof Error ? error.message : 'Renewal failed.' });
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className={cn('flex flex-col gap-1.5', className)}>
      <Button type="button" size={size} variant={variant} onClick={() => void renew()} disabled={busy}>
        {busy ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <RefreshCw className="h-3.5 w-3.5" />}
        {busy ? 'Renewing…' : label}
      </Button>
      {result && (
        <p className={cn('max-w-[260px] text-[11px] font-semibold leading-relaxed', result.ok ? 'text-brand' : 'text-danger')} role="status">
          {result.text}
        </p>
      )}
    </div>
  );
}

export function CancelServiceButton({ serviceId, alreadyRequested = false, className }: { serviceId: string; alreadyRequested?: boolean; className?: string }) {
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [done, setDone] = useState(alreadyRequested);

  const cancel = async () => {
    if (busy || done) return;
    if (!window.confirm('Request cancellation for this service? Our billing team will open a ticket and confirm the effective date. Your server is not deleted immediately.')) return;
    setBusy(true);
    setError(null);
    try {
      await postAction(serviceId, 'cancel');
      setDone(true);
      router.refresh();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Cancellation request failed.');
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className={cn('flex flex-col gap-1', className)}>
      <Button type="button" size="sm" variant="danger" onClick={() => void cancel()} disabled={busy || done}>
        {busy ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <XCircle className="h-3.5 w-3.5" />}
        {done ? 'Cancellation requested' : busy ? 'Sending…' : 'Request cancellation'}
      </Button>
      {error && <p className="max-w-[220px] text-[11px] font-semibold text-danger">{error}</p>}
    </div>
  );
}

export function ReinstallButton({ serviceId, className, onDone }: { serviceId: string; className?: string; onDone?: () => void }) {
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<{ ok: boolean; text: string } | null>(null);

  const reinstall = async () => {
    if (busy) return;
    if (!window.confirm('Reinstall this server? The game panel will rerun the install script. Existing files may be overwritten or erased depending on the selected game profile.')) return;
    setBusy(true);
    setMessage(null);
    try {
      await postAction(serviceId, 'reinstall');
      setMessage({ ok: true, text: 'Reinstall started. The service status updates when the provider confirms.' });
      onDone?.();
      router.refresh();
    } catch (error) {
      setMessage({ ok: false, text: error instanceof Error ? error.message : 'Reinstall failed.' });
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className={cn('flex flex-col gap-1', className)}>
      <Button type="button" size="sm" variant="secondary" onClick={() => void reinstall()} disabled={busy}>
        {busy ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <RotateCcw className="h-3.5 w-3.5" />}
        {busy ? 'Starting…' : 'Reinstall'}
      </Button>
      {message && <span className={cn('text-[11px] font-semibold', message.ok ? 'text-brand' : 'text-danger')}>{message.text}</span>}
    </div>
  );
}

export function CopyField({ value, label, className }: { value: string; label?: string; className?: string }) {
  const [copied, setCopied] = useState(false);
  const copy = async () => {
    try {
      await navigator.clipboard.writeText(value);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 1500);
    } catch {
      /* ignore */
    }
  };
  return (
    <button type="button" onClick={() => void copy()} className={cn('inline-flex items-center gap-1.5 rounded-lg border border-line bg-elevated/60 px-2 py-1 font-mono text-[11px] text-ink transition hover:border-brand/40', className)} aria-label={`Copy ${label ?? 'value'}`}>
      {copied ? <Check className="h-3 w-3 text-brand" /> : <Copy className="h-3 w-3 text-muted" />}
      <span className="max-w-[200px] truncate">{copied ? 'Copied' : value}</span>
    </button>
  );
}
