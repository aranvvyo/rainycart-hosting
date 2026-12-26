'use client';

import { useState, type FormEvent } from 'react';
import { ArrowRight, Eye, EyeOff, Loader2, ShieldCheck } from 'lucide-react';
import { Button, Field } from '@/components/ui';

export function AdminInviteAcceptForm({ token }: { token: string }) {
  const [password, setPassword] = useState('');
  const [confirm, setConfirm] = useState('');
  const [show, setShow] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [done, setDone] = useState(false);

  const submit = async (event: FormEvent) => {
    event.preventDefault();
    setError(null);
    if (!token) {
      setError('This invitation link is missing its token. Ask a Super Admin for a new invitation.');
      return;
    }
    if (password !== confirm) {
      setError('The two passwords do not match.');
      return;
    }
    setBusy(true);
    try {
      const response = await fetch('/api/admin-auth/accept-invite', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ token, password }),
      });
      const body = await response.json().catch(() => null);
      if (!response.ok || !body?.ok) {
        setError(body?.error || 'Could not accept the invitation.');
        return;
      }
      setDone(true);
    } catch {
      setError('Could not reach the server. Try again shortly.');
    } finally {
      setBusy(false);
    }
  };

  if (done) {
    return (
      <div className="card-base p-6 sm:p-8">
        <h1 className="font-display text-[28px] font-extrabold tracking-[-0.035em] text-ink">Administrator account ready</h1>
        <p className="mt-2 text-sm leading-relaxed text-muted">Your password is set and your staff account is active. Sign in with your email, password and the email verification code.</p>
        <Button className="mt-6 w-full" size="lg" onClick={() => { window.location.href = '/staff-login'; }}>
          Continue to administrator sign in <ArrowRight className="h-4 w-4" />
        </Button>
      </div>
    );
  }

  return (
    <div className="card-base p-6 sm:p-8">
      <h1 className="font-display text-[28px] font-extrabold tracking-[-0.035em] text-ink">Set your admin password</h1>
      <p className="mt-2 text-sm leading-relaxed text-muted">This invitation can be used once and expires after 72 hours. Use at least 8 characters. Choose a password that's easy for you to remember.</p>
      <form onSubmit={submit} className="mt-6 space-y-4">
        {error && <p role="alert" className="rounded-xl border border-danger/30 bg-danger/10 px-3.5 py-3 text-sm text-danger">{error}</p>}
        {!token && <p role="alert" className="rounded-xl border border-danger/30 bg-danger/10 px-3.5 py-3 text-sm text-danger">This link is missing its invitation token.</p>}
        <Field label="New password" htmlFor="invite-password">
          <div className="relative">
            <input id="invite-password" type={show ? 'text' : 'password'} className="input-base pr-11" value={password} onChange={(event) => setPassword(event.target.value)} autoComplete="new-password" required disabled={busy} />
            <button type="button" onClick={() => setShow((value) => !value)} aria-label={show ? 'Hide password' : 'Show password'} className="absolute right-3 top-1/2 -translate-y-1/2 text-muted transition hover:text-ink" tabIndex={-1}>
              {show ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
            </button>
          </div>
        </Field>
        <Field label="Confirm password" htmlFor="invite-confirm">
          <input id="invite-confirm" type={show ? 'text' : 'password'} className="input-base" value={confirm} onChange={(event) => setConfirm(event.target.value)} autoComplete="new-password" required disabled={busy} />
        </Field>
        <Button type="submit" size="lg" className="w-full" disabled={busy || !token}>
          {busy ? <><Loader2 className="h-4 w-4 animate-spin" /> Activating…</> : <><ShieldCheck className="h-4 w-4" /> Activate administrator account</>}
        </Button>
      </form>
    </div>
  );
}
