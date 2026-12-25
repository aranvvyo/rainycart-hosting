'use client';

import Link from 'next/link';
import { useEffect, useState, type FormEvent, type ReactNode } from 'react';
import {
  AlertCircle,
  ArrowRight,
  CheckCircle2,
  Eye,
  EyeOff,
  KeyRound,
  Loader2,
  Mail,
  ShieldCheck,
  UserPlus,
} from 'lucide-react';
import { Button, Field } from '@/components/ui';
import { useCurrency } from '@/components/providers';
import { cn } from '@/lib/utils';

function Alert({ type = 'error', children }: { type?: 'error' | 'success' | 'info'; children: ReactNode }) {
  const styles = {
    error: 'border-danger/30 bg-danger/10 text-danger',
    success: 'border-brand/30 bg-brand-soft text-ink',
    info: 'border-info/30 bg-info/10 text-info',
  };
  const Icon = type === 'success' ? CheckCircle2 : AlertCircle;
  return (
    <div role={type === 'error' ? 'alert' : 'status'} className={cn('flex items-start gap-2.5 rounded-xl border px-3.5 py-3 text-sm leading-relaxed', styles[type])}>
      <Icon className="mt-0.5 h-4 w-4 shrink-0" />
      <div className="min-w-0">{children}</div>
    </div>
  );
}

function AuthCard({ title, subtitle, children, footer }: { title: string; subtitle: ReactNode; children: ReactNode; footer?: ReactNode }) {
  return (
    <div className="card-base p-6 sm:p-8">
      <h1 className="font-display text-[28px] font-extrabold tracking-[-0.035em] text-ink">{title}</h1>
      <p className="mt-2 text-sm leading-relaxed text-muted">{subtitle}</p>
      <div className="mt-7">{children}</div>
      {footer && <div className="mt-6 border-t border-line pt-5 text-center text-sm text-muted">{footer}</div>}
    </div>
  );
}

function PasswordInput({
  id,
  value,
  onChange,
  placeholder,
  autoComplete,
  disabled,
}: {
  id: string;
  value: string;
  onChange: (value: string) => void;
  placeholder?: string;
  autoComplete?: string;
  disabled?: boolean;
}) {
  const [show, setShow] = useState(false);
  return (
    <div className="relative">
      <input
        id={id}
        type={show ? 'text' : 'password'}
        className="input-base pr-11"
        value={value}
        onChange={(event) => onChange(event.target.value)}
        placeholder={placeholder ?? '••••••••••'}
        autoComplete={autoComplete}
        disabled={disabled}
        required
      />
      <button
        type="button"
        onClick={() => setShow((current) => !current)}
        aria-label={show ? 'Hide password' : 'Show password'}
        className="absolute right-3 top-1/2 -translate-y-1/2 text-muted transition hover:text-ink"
        tabIndex={-1}
      >
        {show ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
      </button>
    </div>
  );
}

function safeNext(next?: string | null): string | null {
  if (!next) return null;
  if (!next.startsWith('/') || next.startsWith('//')) return null;
  return next;
}

/* --------------------------------- LOGIN ---------------------------------- */

export function LoginForm({ next }: { next?: string | null }) {
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [token, setToken] = useState('');
  const [requires2FA, setRequires2FA] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const target = safeNext(next);

  const submit = async (event: FormEvent) => {
    event.preventDefault();
    if (busy) return;
    setBusy(true);
    setError(null);
    try {
      const response = await fetch('/api/auth/login', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ email, password, token: token || undefined }),
      });
      const body = await response.json().catch(() => null);
      if (!response.ok || !body?.ok) {
        if (body?.requires2FA) setRequires2FA(true);
        setError(body?.error || 'Sign in failed. Please try again.');
        return;
      }
      window.location.href = target || body.data.redirect || '/dashboard';
    } catch {
      setError('Could not reach the server. Check your connection and try again.');
    } finally {
      setBusy(false);
    }
  };

  return (
    <AuthCard
      title="Welcome back"
      subtitle="Sign in to manage your servers, invoices and support tickets."
      footer={
        <>
          New to RainyCart?{' '}
          <Link href={`/register${target ? `?next=${encodeURIComponent(target)}` : ''}`} className="font-bold text-brand underline-offset-2 hover:underline">
            Create an account
          </Link>
        </>
      }
    >
      <form onSubmit={submit} className="space-y-4">
        {error && <Alert>{error}</Alert>}
        <Field label="Email address" htmlFor="login-email">
          <div className="relative">
            <Mail className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-muted" />
            <input
              id="login-email"
              type="email"
              className="input-base pl-10"
              placeholder="you@example.com"
              value={email}
              onChange={(event) => setEmail(event.target.value)}
              autoComplete="email"
              required
              disabled={busy}
            />
          </div>
        </Field>
        <Field
          label="Password"
          htmlFor="login-password"
          hint={!requires2FA ? <Link href="/forgot-password" className="font-semibold text-brand underline-offset-2 hover:underline">Forgot password?</Link> : undefined}
        >
          <PasswordInput id="login-password" value={password} onChange={setPassword} autoComplete="current-password" disabled={busy} />
        </Field>
        {requires2FA && (
          <Field label="Authenticator code" htmlFor="login-token" hint="Enter the 6-digit code from your authenticator app.">
            <div className="relative">
              <ShieldCheck className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-brand" />
              <input
                id="login-token"
                inputMode="numeric"
                pattern="[0-9 ]*"
                maxLength={7}
                className="input-base pl-10 font-mono text-base tracking-[0.3em]"
                placeholder="000000"
                value={token}
                onChange={(event) => setToken(event.target.value.replace(/[^\d]/g, '').slice(0, 6))}
                autoComplete="one-time-code"
                required
                disabled={busy}
              />
            </div>
          </Field>
        )}
        <Button type="submit" size="lg" className="w-full" disabled={busy}>
          {busy ? <><Loader2 className="h-4 w-4 animate-spin" /> Signing in…</> : <>{requires2FA ? 'Verify and sign in' : 'Sign in'} <ArrowRight className="h-4 w-4" /></>}
        </Button>
      </form>
      <p className="mt-5 flex items-center justify-center gap-1.5 text-[11px] text-muted">
        <KeyRound className="h-3.5 w-3.5 text-brand" /> Sessions are protected with HTTP-only cookies.
      </p>
    </AuthCard>
  );
}

/* -------------------------------- REGISTER -------------------------------- */

export function RegisterForm({ referralCode, next }: { referralCode?: string | null; next?: string | null }) {
  const { currency } = useCurrency();
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [confirm, setConfirm] = useState('');
  const [referral, setReferral] = useState(referralCode ?? '');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [registered, setRegistered] = useState<{ devUrl?: string } | null>(null);
  const target = safeNext(next);

  const strength = [
    password.length >= 10,
    /[a-z]/.test(password) && /[A-Z]/.test(password),
    /\d/.test(password),
    /[^A-Za-z0-9]/.test(password),
  ];

  const submit = async (event: FormEvent) => {
    event.preventDefault();
    if (busy) return;
    setError(null);
    if (password !== confirm) {
      setError('The two passwords do not match.');
      return;
    }
    setBusy(true);
    try {
      const response = await fetch('/api/auth/register', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ name, email, password, currency, referralCode: referral.trim() || undefined }),
      });
      const body = await response.json().catch(() => null);
      if (!response.ok || !body?.ok) {
        setError(body?.error || 'Could not create your account. Please try again.');
        return;
      }
      setRegistered({ devUrl: body.data.devVerificationUrl });
    } catch {
      setError('Could not reach the server. Check your connection and try again.');
    } finally {
      setBusy(false);
    }
  };

  if (registered) {
    return (
      <AuthCard title="Account created" subtitle="One last step: confirm your email address so you can place orders.">
        <div className="space-y-4">
          {registered.devUrl ? (
            <Alert type="info">
              <p className="font-bold">Development mode: email delivery is not configured.</p>
              <p className="mt-1">Use this one-time link to verify your email:</p>
              <a href={registered.devUrl} className="mt-2 inline-block break-all font-semibold text-brand underline">Verify my email</a>
            </Alert>
          ) : (
            <Alert type="success">We sent a verification link to <strong>{email}</strong>. Open it to verify your account.</Alert>
          )}
          <Button onClick={() => (window.location.href = target || '/dashboard')} size="lg" className="w-full">
            Continue to dashboard <ArrowRight className="h-4 w-4" />
          </Button>
        </div>
      </AuthCard>
    );
  }

  return (
    <AuthCard
      title="Create your account"
      subtitle="Deploy your first server in minutes. No credit card needed to browse."
      footer={
        <>
          Already have an account?{' '}
          <Link href={`/login${target ? `?next=${encodeURIComponent(target)}` : ''}`} className="font-bold text-brand underline-offset-2 hover:underline">
            Sign in
          </Link>
        </>
      }
    >
      <form onSubmit={submit} className="space-y-4">
        {error && <Alert>{error}</Alert>}
        <Field label="Full name" htmlFor="reg-name">
          <input id="reg-name" className="input-base" placeholder="Aarav Sharma" value={name} onChange={(event) => setName(event.target.value)} autoComplete="name" minLength={2} maxLength={80} required disabled={busy} />
        </Field>
        <Field label="Email address" htmlFor="reg-email">
          <input id="reg-email" type="email" className="input-base" placeholder="you@example.com" value={email} onChange={(event) => setEmail(event.target.value)} autoComplete="email" required disabled={busy} />
        </Field>
        <Field label="Password" htmlFor="reg-password" hint="At least 10 characters with upper, lower and a number.">
          <PasswordInput id="reg-password" value={password} onChange={setPassword} autoComplete="new-password" disabled={busy} />
          <div className="mt-2 grid grid-cols-4 gap-1.5" aria-hidden="true">
            {strength.map((ok, index) => (
              <span key={index} className={cn('h-1 rounded-full transition-colors', ok ? 'bg-brand' : 'bg-line')} />
            ))}
          </div>
        </Field>
        <Field label="Confirm password" htmlFor="reg-confirm">
          <PasswordInput id="reg-confirm" value={confirm} onChange={setConfirm} autoComplete="new-password" disabled={busy} />
        </Field>
        <Field label="Referral code (optional)" htmlFor="reg-referral">
          <input id="reg-referral" className="input-base uppercase" placeholder="e.g. AARAV10" value={referral} onChange={(event) => setReferral(event.target.value.toUpperCase())} maxLength={40} disabled={busy} />
        </Field>
        <Button type="submit" size="lg" className="w-full" disabled={busy}>
          {busy ? <><Loader2 className="h-4 w-4 animate-spin" /> Creating account…</> : <><UserPlus className="h-4 w-4" /> Create account</>}
        </Button>
        <p className="text-center text-[11px] leading-relaxed text-muted">
          By creating an account you agree to our <Link href="/legal/terms" className="underline underline-offset-2 hover:text-ink">Terms</Link> and{' '}
          <Link href="/legal/privacy" className="underline underline-offset-2 hover:text-ink">Privacy Policy</Link>. Display currency is set to {currency}; you can change it any time.
        </p>
      </form>
    </AuthCard>
  );
}

/* ----------------------------- FORGOT PASSWORD ---------------------------- */

export function ForgotForm() {
  const [email, setEmail] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [result, setResult] = useState<{ message: string; devResetUrl?: string } | null>(null);

  const submit = async (event: FormEvent) => {
    event.preventDefault();
    setBusy(true);
    setError(null);
    try {
      const response = await fetch('/api/auth/forgot-password', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ email }),
      });
      const body = await response.json().catch(() => null);
      if (!response.ok || !body?.ok) {
        setError(body?.error || 'Could not send a reset link. Try again shortly.');
        return;
      }
      setResult(body.data);
    } catch {
      setError('Could not reach the server. Try again shortly.');
    } finally {
      setBusy(false);
    }
  };

  return (
    <AuthCard
      title="Reset your password"
      subtitle="Enter your account email and we will send a secure reset link that expires in 60 minutes."
      footer={<Link href="/login" className="font-bold text-brand underline-offset-2 hover:underline">Back to sign in</Link>}
    >
      <form onSubmit={submit} className="space-y-4">
        {error && <Alert>{error}</Alert>}
        {result && (
          <Alert type="success">
            {result.message}
            {result.devResetUrl && (
              <>
                <p className="mt-2 font-bold">Development mode: email delivery is not configured.</p>
                <a href={result.devResetUrl} className="mt-1 inline-block break-all font-semibold text-brand underline">Open reset link</a>
              </>
            )}
          </Alert>
        )}
        <Field label="Email address" htmlFor="forgot-email">
          <div className="relative">
            <Mail className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-muted" />
            <input id="forgot-email" type="email" className="input-base pl-10" placeholder="you@example.com" value={email} onChange={(event) => setEmail(event.target.value)} autoComplete="email" required disabled={busy} />
          </div>
        </Field>
        <Button type="submit" size="lg" className="w-full" disabled={busy}>
          {busy ? <><Loader2 className="h-4 w-4 animate-spin" /> Sending…</> : <>Send reset link <ArrowRight className="h-4 w-4" /></>}
        </Button>
      </form>
    </AuthCard>
  );
}

/* ----------------------------- RESET PASSWORD ----------------------------- */

export function ResetForm({ token }: { token?: string | null }) {
  const [password, setPassword] = useState('');
  const [confirm, setConfirm] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [done, setDone] = useState(false);

  const submit = async (event: FormEvent) => {
    event.preventDefault();
    setError(null);
    if (!token) {
      setError('This reset link is missing its token. Request a new link.');
      return;
    }
    if (password !== confirm) {
      setError('The two passwords do not match.');
      return;
    }
    setBusy(true);
    try {
      const response = await fetch('/api/auth/reset-password', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ token, password }),
      });
      const body = await response.json().catch(() => null);
      if (!response.ok || !body?.ok) {
        setError(body?.error || 'Could not reset your password.');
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
      <AuthCard title="Password updated" subtitle="For your security, all existing sessions were signed out.">
        <Button onClick={() => (window.location.href = '/login')} size="lg" className="w-full">
          Sign in with your new password <ArrowRight className="h-4 w-4" />
        </Button>
      </AuthCard>
    );
  }

  return (
    <AuthCard title="Choose a new password" subtitle="Use at least 10 characters with upper and lower case letters and a number." footer={<Link href="/login" className="font-bold text-brand underline-offset-2 hover:underline">Back to sign in</Link>}>
      <form onSubmit={submit} className="space-y-4">
        {error && <Alert>{error}</Alert>}
        {!token && <Alert>This link is missing a reset token. Request a new link from the forgot password page.</Alert>}
        <Field label="New password" htmlFor="reset-password">
          <PasswordInput id="reset-password" value={password} onChange={setPassword} autoComplete="new-password" disabled={busy} />
        </Field>
        <Field label="Confirm new password" htmlFor="reset-confirm">
          <PasswordInput id="reset-confirm" value={confirm} onChange={setConfirm} autoComplete="new-password" disabled={busy} />
        </Field>
        <Button type="submit" size="lg" className="w-full" disabled={busy || !token}>
          {busy ? <><Loader2 className="h-4 w-4 animate-spin" /> Updating…</> : <>Update password <ArrowRight className="h-4 w-4" /></>}
        </Button>
      </form>
    </AuthCard>
  );
}

/* ------------------------------ VERIFY EMAIL ------------------------------ */

export function VerifyForm({ token }: { token?: string | null }) {
  const [state, setState] = useState<'working' | 'done' | 'error'>(token ? 'working' : 'error');
  const [error, setError] = useState<string | null>(token ? null : 'This verification link is missing its token.');

  useEffect(() => {
    if (!token) return;
    let cancelled = false;
    (async () => {
      try {
        const response = await fetch('/api/auth/verify-email', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ token }),
        });
        const body = await response.json().catch(() => null);
        if (cancelled) return;
        if (!response.ok || !body?.ok) {
          setError(body?.error || 'This verification link is invalid or has expired.');
          setState('error');
          return;
        }
        setState('done');
      } catch {
        if (cancelled) return;
        setError('Could not reach the server. Please try again.');
        setState('error');
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [token]);

  return (
    <AuthCard
      title={state === 'done' ? 'Email verified' : state === 'error' ? 'Verification problem' : 'Verifying your email'}
      subtitle={state === 'done' ? 'Your email address is confirmed. You can now place orders and receive notifications.' : state === 'working' ? 'This only takes a moment.' : 'You can request a new verification link from your profile.'}
    >
      {state === 'working' && (
        <div className="flex items-center gap-3 rounded-xl border border-line bg-elevated/50 px-4 py-4 text-sm text-muted">
          <Loader2 className="h-5 w-5 animate-spin text-brand" /> Checking your verification token…
        </div>
      )}
      {state === 'error' && <Alert>{error}</Alert>}
      {state === 'done' && (
        <div className="flex items-center gap-3 rounded-xl border border-brand/30 bg-brand-soft px-4 py-4 text-sm font-semibold text-ink">
          <CheckCircle2 className="h-5 w-5 text-brand" /> Your account is ready.
        </div>
      )}
      <div className="mt-5 flex flex-col gap-2.5">
        {state === 'done' && (
          <Button onClick={() => (window.location.href = '/dashboard')} size="lg" className="w-full">
            Open dashboard <ArrowRight className="h-4 w-4" />
          </Button>
        )}
        <Link href="/login" className="inline-flex h-11 w-full items-center justify-center rounded-xl border border-line bg-card text-sm font-bold text-ink transition hover:border-brand/40">
          Go to sign in
        </Link>
      </div>
    </AuthCard>
  );
}
