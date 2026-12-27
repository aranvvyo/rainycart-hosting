'use client';

import Link from 'next/link';
import { useEffect, useState, type FormEvent, type ReactNode } from 'react';
import {
  AlertCircle,
  ArrowLeft,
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

/** Login | Signup switch shown at the top of the customer auth card. */
function AuthTabs({ active }: { active: 'login' | 'signup' }) {
  const tabs = [
    { key: 'login' as const, label: 'Login', href: '/login' },
    { key: 'signup' as const, label: 'Signup', href: '/register' },
  ];
  return (
    <div role="tablist" aria-label="Account access" className="mb-6 grid grid-cols-2 gap-1 rounded-xl border border-line bg-surface p-1">
      {tabs.map((tab) => (
        <Link
          key={tab.key}
          href={tab.href}
          role="tab"
          aria-selected={active === tab.key}
          className={cn(
            'inline-flex h-10 items-center justify-center rounded-lg text-sm font-bold transition',
            active === tab.key ? 'bg-brand text-brand-ink shadow-sm' : 'text-muted hover:text-ink'
          )}
        >
          {tab.label}
        </Link>
      ))}
    </div>
  );
}

function AuthCard({
  title,
  subtitle,
  children,
  footer,
  tabs,
}: {
  title: string;
  subtitle: ReactNode;
  children: ReactNode;
  footer?: ReactNode;
  tabs?: 'login' | 'signup';
}) {
  return (
    <div className="card-base p-6 sm:p-8">
      {tabs && <AuthTabs active={tabs} />}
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

function useCooldown(initial = 0) {
  const [cooldown, setCooldown] = useState(initial);
  useEffect(() => {
    if (cooldown <= 0) return;
    const timer = window.setInterval(() => setCooldown((current) => Math.max(0, current - 1)), 1000);
    return () => window.clearInterval(timer);
  }, [cooldown]);
  return [cooldown, setCooldown] as const;
}

function OtpField({
  id,
  value,
  onChange,
  disabled,
}: {
  id: string;
  value: string;
  onChange: (value: string) => void;
  disabled?: boolean;
}) {
  return (
    <Field label="Email verification code" htmlFor={id} hint="Enter the 6-digit code we emailed you. It expires in a few minutes.">
      <div className="relative">
        <ShieldCheck className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-brand" />
        <input
          id={id}
          inputMode="numeric"
          pattern="[0-9]*"
          maxLength={6}
          className="input-base pl-10 text-center font-mono text-xl tracking-[0.45em]"
          placeholder="000000"
          value={value}
          onChange={(event) => onChange(event.target.value.replace(/[^\d]/g, '').slice(0, 6))}
          autoComplete="one-time-code"
          required
          disabled={disabled}
        />
      </div>
    </Field>
  );
}

function DevOtp({ code }: { code?: string }) {
  if (!code) return null;
  return (
    <Alert type="info">
      <p className="font-bold">Development mode: email delivery is not configured.</p>
      <p className="mt-1">Use this one-time code: <span className="font-mono text-base font-extrabold tracking-widest text-ink">{code}</span></p>
    </Alert>
  );
}

function safeNext(next?: string | null): string | null {
  if (!next) return null;
  if (!next.startsWith('/') || next.startsWith('//')) return null;
  return next;
}

/* --------------------------------- LOGIN ---------------------------------- */

export function LoginForm({ next, mode = 'customer' }: { next?: string | null; mode?: 'customer' | 'admin' }) {
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [token, setToken] = useState('');
  const [otp, setOtp] = useState('');
  const [requires2FA, setRequires2FA] = useState(false);
  const [stage, setStage] = useState<'password' | 'otp'>('password');
  const [devOtp, setDevOtp] = useState<string | undefined>();
  const [info, setInfo] = useState<string | null>(null);
  const [cooldown, setCooldown] = useCooldown(0);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const target = safeNext(next);

  const requestOtp = async (mode: 'login' | 'resend') => {
    setBusy(true);
    setError(null);
    try {
      const endpoint = mode === 'login' ? '/api/auth/login' : '/api/auth/resend-otp';
      const payload = mode === 'login' ? { email, password, token: token || undefined } : { email, purpose: 'LOGIN' };
      const response = await fetch(endpoint, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
      });
      const body = await response.json().catch(() => null);
      if (!response.ok || !body?.ok) {
        if (body?.requires2FA) setRequires2FA(true);
        setError(body?.error || 'Sign in failed. Please try again.');
        return;
      }
      if (body.data.otpRequired) {
        // The provider refused the email and no dev code is shown: do not present an empty code step.
        if (body.data.sent === false && !body.data.cooldown && !body.data.devOtp) {
          setError('We could not email your sign-in code right now. Wait a few minutes and try again, or contact support if it keeps happening.');
          return;
        }
        setStage('otp');
        setOtp('');
        setDevOtp(body.data.devOtp);
        setCooldown(Number(body.data.retryAfterSeconds ?? 0));
        setInfo(
          body.data.cooldown && mode === 'resend'
            ? `Please wait ${body.data.retryAfterSeconds ?? 60}s before requesting another code.`
            : `We sent a 6-digit sign-in code to ${email}.`
        );
      }
    } catch {
      setError('Could not reach the server. Check your connection and try again.');
    } finally {
      setBusy(false);
    }
  };

  const submit = async (event: FormEvent) => {
    event.preventDefault();
    if (busy) return;
    if (stage === 'password') {
      await requestOtp('login');
      return;
    }
    setBusy(true);
    setError(null);
    try {
      const response = await fetch('/api/auth/verify-otp', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ email, code: otp, purpose: 'LOGIN', password }),
      });
      const body = await response.json().catch(() => null);
      if (!response.ok || !body?.ok) {
        setError(body?.error || 'That code is not valid. Try again.');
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
      tabs={mode === 'admin' || stage === 'otp' ? undefined : 'login'}
      title={stage === 'otp' ? 'Check your email' : mode === 'admin' ? 'Administrator sign in' : 'Welcome back'}
      subtitle={stage === 'otp' ? `Enter the one-time code sent to ${email || 'your email'} to finish signing in.` : mode === 'admin' ? 'Staff accounts only. Sign-in history and failed attempts are recorded.' : 'Sign in to manage your servers, invoices and support tickets.'}
      footer={
        mode === 'admin' ? (
          <>
            Customer account?{' '}
            <Link href="/login" className="font-bold text-brand underline-offset-2 hover:underline">
              Use the customer sign-in
            </Link>
          </>
        ) : (
          <>
            New to Swappy?{' '}
            <Link href={`/register${target ? `?next=${encodeURIComponent(target)}` : ''}`} className="font-bold text-brand underline-offset-2 hover:underline">
              Create an account
            </Link>
          </>
        )
      }
    >
      <form onSubmit={submit} className="space-y-4">
        {error && <Alert>{error}</Alert>}
        {stage === 'otp' && info && !error && <Alert type="info">{info}</Alert>}
        {stage === 'otp' && <DevOtp code={devOtp} />}
        {stage === 'password' ? (
          <>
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
              hint={<Link href={mode === 'admin' ? '/forgot-password?staff=1' : '/forgot-password'} className="font-semibold text-brand underline-offset-2 hover:underline">Forgot password?</Link>}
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
          </>
        ) : (
          <>
            <OtpField id="login-otp" value={otp} onChange={setOtp} disabled={busy} />
            <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
              <button type="button" onClick={() => { setStage('password'); setError(null); setInfo(null); setDevOtp(undefined); }} className="inline-flex items-center gap-1 font-semibold text-muted transition hover:text-ink">
                <ArrowLeft className="h-3.5 w-3.5" /> Use another email
              </button>
              <button
                type="button"
                disabled={busy || cooldown > 0}
                onClick={() => void requestOtp('resend')}
                className="font-semibold text-brand underline-offset-2 hover:underline disabled:cursor-not-allowed disabled:text-muted disabled:no-underline"
              >
                {cooldown > 0 ? `Resend code in ${cooldown}s` : 'Resend code'}
              </button>
            </div>
          </>
        )}
        <Button type="submit" size="lg" className="w-full" disabled={busy || (stage === 'otp' && otp.length !== 6)}>
          {busy ? (
            <><Loader2 className="h-4 w-4 animate-spin" /> {stage === 'otp' ? 'Verifying…' : 'Checking…'}</>
          ) : stage === 'otp' ? (
            <>Verify and sign in <ArrowRight className="h-4 w-4" /></>
          ) : (
            <>{requires2FA ? 'Continue with authenticator code' : 'Continue'} <ArrowRight className="h-4 w-4" /></>
          )}
        </Button>
      </form>
      <p className="mt-5 flex items-center justify-center gap-1.5 text-[11px] text-muted">
        <KeyRound className="h-3.5 w-3.5 text-brand" /> {mode === 'admin' ? 'Administrator access requires a verified email step and optional authenticator 2FA. Sessions use HTTP-only cookies.' : 'Email OTP step-up protects every sign-in. Sessions use HTTP-only cookies.'}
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
  const [acceptTerms, setAcceptTerms] = useState(false);
  const [otp, setOtp] = useState('');
  const [stage, setStage] = useState<'form' | 'otp'>('form');
  const [devOtp, setDevOtp] = useState<string | undefined>();
  const [info, setInfo] = useState<string | null>(null);
  const [cooldown, setCooldown] = useCooldown(0);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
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
    if (stage === 'form' && password !== confirm) {
      setError('The two passwords do not match.');
      return;
    }
    if (stage === 'form' && !acceptTerms) {
      setError('Please accept the Terms & Conditions and Privacy Policy to continue.');
      return;
    }
    setBusy(true);
    try {
      if (stage === 'form') {
        const response = await fetch('/api/auth/register', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ name, email, password, currency, referralCode: referral.trim() || undefined, acceptTerms }),
        });
        const body = await response.json().catch(() => null);
        if (!response.ok || !body?.ok) {
          setError(body?.error || 'Could not create your account. Please try again.');
          return;
        }
        if (body.data.registered) {
          // Verification is switched off on the server: the session is already created, so go straight in.
          window.location.href = body.data.redirect || '/dashboard';
          return;
        }
        setStage('otp');
        setOtp('');
        setDevOtp(body.data.devOtp);
        setCooldown(Number(body.data.retryAfterSeconds ?? 0));
        setInfo(`We sent a 6-digit verification code to ${email}.`);
        return;
      }
      const response = await fetch('/api/auth/verify-otp', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ email, code: otp, purpose: 'REGISTER', password }),
      });
      const body = await response.json().catch(() => null);
      if (!response.ok || !body?.ok) {
        setError(body?.error || 'That code is not valid. Try again.');
        return;
      }
      window.location.href = target || body.data.redirect || '/dashboard';
    } catch {
      setError('Could not reach the server. Check your connection and try again.');
    } finally {
      setBusy(false);
    }
  };

  const resend = async () => {
    if (busy || cooldown > 0) return;
    setBusy(true);
    setError(null);
    try {
      const response = await fetch('/api/auth/resend-otp', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ email, purpose: 'REGISTER' }),
      });
      const body = await response.json().catch(() => null);
      if (!response.ok || !body?.ok) {
        setError(body?.error || 'Could not resend the code.');
        return;
      }
      setDevOtp(body.data.devOtp);
      setCooldown(Number(body.data.retryAfterSeconds ?? 0));
      setInfo(body.data.cooldown ? `Please wait ${body.data.retryAfterSeconds ?? 60}s before requesting another code.` : `A new code was sent to ${email}.`);
    } catch {
      setError('Could not reach the server. Try again shortly.');
    } finally {
      setBusy(false);
    }
  };

  if (stage === 'otp') {
    return (
      <AuthCard
        title="Verify your email"
        subtitle={`Enter the 6-digit code sent to ${email} to activate your Swappy account.`}
        footer={
          <button type="button" onClick={() => { setStage('form'); setError(null); setDevOtp(undefined); }} className="inline-flex items-center gap-1 font-bold text-brand underline-offset-2 hover:underline">
            <ArrowLeft className="h-3.5 w-3.5" /> Change details
          </button>
        }
      >
        <form onSubmit={submit} className="space-y-4">
          {error && <Alert>{error}</Alert>}
          {info && !error && <Alert type="info">{info}</Alert>}
          <DevOtp code={devOtp} />
          <OtpField id="reg-otp" value={otp} onChange={setOtp} disabled={busy} />
          <Button type="submit" size="lg" className="w-full" disabled={busy || otp.length !== 6}>
            {busy ? <><Loader2 className="h-4 w-4 animate-spin" /> Verifying…</> : <>Verify email and create account <ArrowRight className="h-4 w-4" /></>}
          </Button>
          <div className="text-center text-xs">
            <button
              type="button"
              disabled={busy || cooldown > 0}
              onClick={() => void resend()}
              className="font-semibold text-brand underline-offset-2 hover:underline disabled:cursor-not-allowed disabled:text-muted disabled:no-underline"
            >
              {cooldown > 0 ? `Resend code in ${cooldown}s` : 'Resend code'}
            </button>
          </div>
        </form>
      </AuthCard>
    );
  }

  return (
    <AuthCard
      tabs="signup"
      title="Create your account"
      subtitle="Deploy your first server in minutes."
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
        <Field label="Password" htmlFor="reg-password" hint="Use at least 8 characters. Choose a password that's easy for you to remember.">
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
        <label className="flex items-start gap-3 text-sm leading-relaxed text-muted">
          <input
            type="checkbox"
            checked={acceptTerms}
            onChange={(event) => setAcceptTerms(event.target.checked)}
            disabled={busy}
            required
            className="mt-1 h-4 w-4 shrink-0 accent-brand"
          />
          <span>
            I have read and agree to the{' '}
            <Link href="/legal/terms" className="font-semibold text-brand underline-offset-2 hover:underline">Terms &amp; Conditions</Link> and the{' '}
            <Link href="/legal/privacy" className="font-semibold text-brand underline-offset-2 hover:underline">Privacy Policy</Link>.
          </span>
        </label>
        <Button type="submit" size="lg" className="w-full" disabled={busy || !acceptTerms}>
          {busy ? <><Loader2 className="h-4 w-4 animate-spin" /> Creating account…</> : <><UserPlus className="h-4 w-4" /> Create account</>}
        </Button>
        <p className="text-center text-[11px] leading-relaxed text-muted">Display currency is set to {currency}; you can change it any time.</p>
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
    <AuthCard title="Choose a new password" subtitle="Use at least 8 characters. Choose a password that's easy for you to remember." footer={<Link href="/login" className="font-bold text-brand underline-offset-2 hover:underline">Back to sign in</Link>}>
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
      subtitle={state === 'done' ? 'Your email address is confirmed. You can now place orders and receive notifications.' : state === 'working' ? 'This only takes a moment.' : 'Sign in to request a new one-time code from your profile.'}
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
