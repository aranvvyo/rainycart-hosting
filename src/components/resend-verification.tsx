'use client';

import { useState } from 'react';
import { CheckCircle2, Loader2, MailCheck } from 'lucide-react';
import { Button } from '@/components/ui';

export function ResendVerificationButton({ compact = false }: { compact?: boolean }) {
  const [busy, setBusy] = useState(false);
  const [code, setCode] = useState('');
  const [email, setEmail] = useState('');
  const [sent, setSent] = useState(false);
  const [message, setMessage] = useState<string | null>(null);
  const [devOtp, setDevOtp] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const resend = async () => {
    setBusy(true);
    setError(null);
    setMessage(null);
    try {
      const response = await fetch('/api/auth/resend-verification', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: '{}' });
      const body = await response.json().catch(() => null);
      if (!response.ok || !body?.ok) throw new Error(body?.error || 'Could not send the verification code.');
      if (body.data.alreadyVerified) {
        setMessage('Your email is already verified.');
      } else if (body.data.cooldown) {
        setMessage(`Please wait ${body.data.retryAfterSeconds ?? 60}s before requesting another code.`);
      } else {
        setSent(true);
        setEmail(body.data.email ?? '');
        setDevOtp(body.data.devOtp ?? null);
        setMessage('Verification code sent. Check your inbox.');
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not send the verification code.');
    } finally {
      setBusy(false);
    }
  };

  const verify = async () => {
    setBusy(true);
    setError(null);
    try {
      const response = await fetch('/api/auth/verify-otp', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ email, code, purpose: 'EMAIL_VERIFY' }),
      });
      const body = await response.json().catch(() => null);
      if (!response.ok || !body?.ok) throw new Error(body?.error || 'Could not verify the code.');
      window.location.reload();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not verify the code.');
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className={compact ? '' : 'mt-3'}>
      <div className="flex flex-wrap items-center gap-2">
        <Button type="button" variant="secondary" size="sm" onClick={() => void resend()} disabled={busy}>
          {busy ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <MailCheck className="h-3.5 w-3.5" />}
          {busy ? 'Sending…' : 'Send verification code'}
        </Button>
        {message && <span className="inline-flex items-center gap-1 text-xs font-semibold text-brand"><CheckCircle2 className="h-3.5 w-3.5" /> {message}</span>}
        {error && <span className="text-xs font-semibold text-danger">{error}</span>}
      </div>
      {devOtp && <p className="mt-2 text-xs font-semibold text-info">Development code: <span className="font-mono tracking-widest">{devOtp}</span></p>}
      {sent && (
        <div className="mt-2 flex max-w-xs items-center gap-2">
          <input
            inputMode="numeric"
            maxLength={6}
            value={code}
            onChange={(event) => setCode(event.target.value.replace(/[^\d]/g, '').slice(0, 6))}
            className="input-base h-9 text-center font-mono tracking-[0.3em]"
            placeholder="000000"
            aria-label="Verification code"
          />
          <Button type="button" size="sm" onClick={() => void verify()} disabled={busy || code.length !== 6}>Verify</Button>
        </div>
      )}
    </div>
  );
}
