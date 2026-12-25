'use client';

import { useState } from 'react';
import { CheckCircle2, Loader2, MailCheck } from 'lucide-react';
import { Button } from '@/components/ui';

export function ResendVerificationButton({ compact = false }: { compact?: boolean }) {
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<string | null>(null);
  const [devUrl, setDevUrl] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const resend = async () => {
    setBusy(true);
    setError(null);
    setMessage(null);
    try {
      const response = await fetch('/api/auth/resend-verification', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: '{}' });
      const body = await response.json().catch(() => null);
      if (!response.ok || !body?.ok) throw new Error(body?.error || 'Could not send the verification email.');
      if (body.data.alreadyVerified) {
        setMessage('Your email is already verified.');
      } else if (body.data.devVerificationUrl) {
        setDevUrl(body.data.devVerificationUrl);
        setMessage('Development mode: use the link below to verify.');
      } else {
        setMessage('Verification email sent. Check your inbox.');
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not send the verification email.');
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className={compact ? '' : 'mt-3'}>
      <div className="flex flex-wrap items-center gap-2">
        <Button type="button" variant="secondary" size="sm" onClick={() => void resend()} disabled={busy}>
          {busy ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <MailCheck className="h-3.5 w-3.5" />}
          {busy ? 'Sending…' : 'Resend verification email'}
        </Button>
        {message && <span className="inline-flex items-center gap-1 text-xs font-semibold text-brand"><CheckCircle2 className="h-3.5 w-3.5" /> {message}</span>}
        {error && <span className="text-xs font-semibold text-danger">{error}</span>}
      </div>
      {devUrl && (
        <a href={devUrl} className="mt-2 inline-block break-all text-xs font-semibold text-brand underline">
          Open verification link
        </a>
      )}
    </div>
  );
}
