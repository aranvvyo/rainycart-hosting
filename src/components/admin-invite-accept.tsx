'use client';

import { useState, type FormEvent } from 'react';
import { ArrowRight, Eye, EyeOff, Loader2, ShieldCheck } from 'lucide-react';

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
    if (password.length < 8) {
      setError('Use at least 8 characters for your password.');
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
      <div className="auth-rise">
        <div className="text-center">
          <h1 className="font-display text-[30px] font-extrabold tracking-[-0.035em] text-white sm:text-[34px]">Administrator Account Ready</h1>
          <p className="mx-auto mt-2 max-w-[340px] text-[13px] leading-relaxed text-[#8fa9a8]">Your password is set and your staff account is active. Sign in with your email and password.</p>
        </div>
        <div className="auth-glass mt-6 rounded-[26px] p-5 sm:p-7">
          <div className="auth-alert auth-alert-success">
            <ShieldCheck className="h-5 w-5 shrink-0 text-[#3fe0c2]" /> Your administrator access is ready.
          </div>
          <button type="button" className="auth-primary mt-5" onClick={() => window.location.assign('/staff-login')}>
            Continue to Admin Sign In <ArrowRight className="h-4 w-4" />
          </button>
        </div>
      </div>
    );
  }

  return (
    <div className="auth-rise">
      <div className="text-center">
        <h1 className="font-display text-[30px] font-extrabold tracking-[-0.035em] text-white sm:text-[34px]">Set Your Admin Password</h1>
        <p className="mx-auto mt-2 max-w-[350px] text-[13px] leading-relaxed text-[#8fa9a8]">This invitation can be used once and expires after 72 hours. Use at least 8 characters.</p>
      </div>
      <div className="auth-glass mt-6 rounded-[26px] p-5 sm:p-7">
        <div className="mb-5 flex items-center gap-2 rounded-2xl border border-[#00BB95]/25 bg-[#009B81]/10 px-3.5 py-2.5 text-xs font-semibold text-[#8ff5e0]">
          <ShieldCheck className="h-4 w-4 shrink-0" /> Swappy Hosting · administrator invitation
        </div>
        <form onSubmit={submit} className="space-y-4">
          {error && (
            <p role="alert" className="auth-alert auth-alert-error">
              {error}
            </p>
          )}
          {!token && (
            <p role="alert" className="auth-alert auth-alert-error">
              This link is missing its invitation token. Ask a Super Admin for a new invitation.
            </p>
          )}
          <div>
            <label className="auth-label" htmlFor="invite-password">New password</label>
            <div className="relative">
              <input id="invite-password" type={show ? 'text' : 'password'} className="auth-input pr-12" placeholder="Enter your new password" value={password} onChange={(event) => setPassword(event.target.value)} autoComplete="new-password" required disabled={busy} />
              <button type="button" onClick={() => setShow((value) => !value)} aria-label={show ? 'Hide password' : 'Show password'} className="absolute right-3 top-1/2 inline-flex h-8 w-8 -translate-y-1/2 items-center justify-center rounded-lg text-[#8fa9a8] transition hover:bg-white/[0.06] hover:text-white" tabIndex={-1}>
                {show ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
              </button>
            </div>
          </div>
          <div>
            <label className="auth-label" htmlFor="invite-confirm">Confirm password</label>
            <input id="invite-confirm" type={show ? 'text' : 'password'} className="auth-input" placeholder="Re-enter your password" value={confirm} onChange={(event) => setConfirm(event.target.value)} autoComplete="new-password" required disabled={busy} />
          </div>
          <button type="submit" className="auth-primary" disabled={busy || !token}>
            {busy ? <><Loader2 className="h-4 w-4 animate-spin" /> Activating…</> : <><ShieldCheck className="h-4 w-4" /> Activate Administrator Account</>}
          </button>
        </form>
      </div>
    </div>
  );
}
