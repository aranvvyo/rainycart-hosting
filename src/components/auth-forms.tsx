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
  Loader2,
  Lock,
  Mail,
  ShieldCheck,
  User,
  UserPlus,
} from 'lucide-react';
import { useCurrency } from '@/components/providers';
import { cn } from '@/lib/utils';

function Alert({ type = 'error', children }: { type?: 'error' | 'success' | 'info'; children: ReactNode }) {
  const styles = {
    error: 'auth-alert auth-alert-error',
    success: 'auth-alert auth-alert-success',
    info: 'auth-alert auth-alert-info',
  };
  const Icon = type === 'success' ? CheckCircle2 : AlertCircle;
  return (
    <div role={type === 'error' ? 'alert' : 'status'} className={styles[type]}>
      <Icon className="mt-0.5 h-4 w-4 shrink-0" />
      <div className="min-w-0">{children}</div>
    </div>
  );
}

function AuthHeader({ title, subtitle }: { title: string; subtitle: ReactNode }) {
  return (
    <div className="text-center">
      <h1 className="font-display text-[30px] font-extrabold tracking-[-0.035em] text-ink sm:text-[34px]">{title}</h1>
      <p className="mx-auto mt-2 max-w-[340px] text-[13px] leading-relaxed text-muted">{subtitle}</p>
    </div>
  );
}

function AuthCard({ title, subtitle, children, footer }: { title: string; subtitle: ReactNode; children: ReactNode; footer?: ReactNode }) {
  return (
    <div className="auth-rise">
      <AuthHeader title={title} subtitle={subtitle} />
      <div className="auth-glass mt-6 rounded-[26px] p-5 sm:p-7">
        {children}
        {footer && <div className="mt-6 text-center text-[13px] text-muted">{footer}</div>}
      </div>
    </div>
  );
}

function InputIcon({ icon: Icon }: { icon: typeof Mail }) {
  return <Icon className="auth-icon" aria-hidden="true" />;
}

function PasswordInput({
  id,
  value,
  onChange,
  placeholder,
  autoComplete,
  disabled,
  icon = true,
}: {
  id: string;
  value: string;
  onChange: (value: string) => void;
  placeholder?: string;
  autoComplete?: string;
  disabled?: boolean;
  icon?: boolean;
}) {
  const [show, setShow] = useState(false);
  return (
    <div className="auth-field relative">
      {icon && <Lock className="auth-icon" aria-hidden="true" />}
      <input
        id={id}
        type={show ? 'text' : 'password'}
        className={cn('auth-input pr-12', icon && 'auth-input-icon')}
        value={value}
        onChange={(event) => onChange(event.target.value)}
        placeholder={placeholder ?? 'Enter your password'}
        autoComplete={autoComplete}
        disabled={disabled}
        required
      />
      <button
        type="button"
        onClick={() => setShow((current) => !current)}
        aria-label={show ? 'Hide password' : 'Show password'}
        className="absolute right-3 top-1/2 inline-flex h-8 w-8 -translate-y-1/2 items-center justify-center rounded-lg text-muted transition hover:bg-elevated hover:text-ink"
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

function OtpField({ id, value, onChange, disabled }: { id: string; value: string; onChange: (value: string) => void; disabled?: boolean }) {
  return (
    <div>
      <label className="auth-label" htmlFor={id}>Email verification code</label>
      <div className="auth-field relative">
        <ShieldCheck className="auth-icon" aria-hidden="true" />
        <input
          id={id}
          inputMode="numeric"
          pattern="[0-9]*"
          maxLength={6}
          className="auth-input auth-input-icon text-center font-mono text-xl tracking-[0.45em]"
          placeholder="000000"
          value={value}
          onChange={(event) => onChange(event.target.value.replace(/[^\d]/g, '').slice(0, 6))}
          autoComplete="one-time-code"
          required
          disabled={disabled}
        />
      </div>
      <p className="mt-2 text-[11px] text-muted">Enter the 6-digit code we emailed you. It expires in a few minutes.</p>
    </div>
  );
}

function safeNext(next?: string | null): string | null {
  if (!next) return null;
  if (!next.startsWith('/') || next.startsWith('//')) return null;
  return next;
}

/** Short error codes from the OAuth callback map to fixed English messages. Unknown codes get a neutral message. */
const OAUTH_ERROR_MESSAGES: Record<string, string> = {
  state: 'We could not sign you in with Google or Discord. Use your email and password, or try again.',
  cancelled: 'Sign-in with Google or Discord was cancelled. Use your email and password, or try again.',
  failed: 'We could not sign you in with Google or Discord. Use your email and password, or try again.',
  unverified: 'Your Google or Discord email is not verified, so we cannot use it to sign in. Verify it with the provider or use your email and password.',
  provider_conflict: 'That Google or Discord account cannot be linked to this account. Use your email and password, or try another provider account.',
  account_blocked: 'This account cannot sign in. Contact support for help.',
  link_password_first: 'Sign in with your password first, then link Google or Discord in your account settings.',
  mfa_required: 'Sign in with your email and password, then enter your authenticator code.',
  staff_refused: 'Staff and admin accounts must sign in with email, password and two-factor authentication.',
  unavailable: 'Google and Discord sign-in is not available right now. Use your email and password.',
};

function oauthErrorMessage(code?: string | null): string | null {
  if (!code) return null;
  return OAUTH_ERROR_MESSAGES[code] ?? OAUTH_ERROR_MESSAGES.failed;
}

function OAuthButtons({ next }: { next?: string | null }) {
  const target = safeNext(next);
  const query = target ? `?next=${encodeURIComponent(target)}` : '';
  const linkClass =
    'inline-flex h-11 items-center justify-center gap-2 rounded-xl border border-line bg-card px-3.5 text-xs font-bold text-ink transition hover:border-brand/40';
  return (
    <div className="mb-5 space-y-3">
      <div className="grid gap-2.5 sm:grid-cols-2">
        <a href={`/api/auth/oauth/google/start${query}`} className={linkClass}>
          Continue with Google
        </a>
        <a href={`/api/auth/oauth/discord/start${query}`} className={linkClass}>
          Continue with Discord
        </a>
      </div>
      <div className="flex items-center gap-3 text-[11px] font-semibold uppercase tracking-wider text-muted">
        <span className="h-px flex-1 bg-line" />
        or use your email
        <span className="h-px flex-1 bg-line" />
      </div>
    </div>
  );
}

/* --------------------------------- LOGIN ---------------------------------- */

export function LoginForm({
  next,
  mode = 'customer',
  registered = false,
  oauthError = null,
}: {
  next?: string | null;
  mode?: 'customer' | 'admin' | 'staff';
  registered?: boolean;
  oauthError?: string | null;
}) {
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [remember, setRemember] = useState(true);
  const [token, setToken] = useState('');
  const [requires2FA, setRequires2FA] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(() => (mode === 'customer' ? oauthErrorMessage(oauthError) : null));
  const target = safeNext(next);
  const isAdmin = mode !== 'customer';
  const isStaffPortal = mode === 'staff';

  const submit = async (event: FormEvent) => {
    event.preventDefault();
    if (busy) return;
    setBusy(true);
    setError(null);
    try {
      const response = await fetch('/api/auth/login', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          email,
          password,
          token: token || undefined,
          remember,
          ...(isAdmin ? { staffOnly: true } : {}),
        }),
      });
      const body = await response.json().catch(() => null);
      if (!response.ok || !body?.ok) {
        if (body?.requires2FA) setRequires2FA(true);
        setError(body?.error || 'Sign in failed. Please try again.');
        return;
      }
      window.location.assign(target || body.data.redirect || (isAdmin ? '/admin' : '/dashboard'));
    } catch {
      setError('Could not reach the server. Check your connection and try again.');
    } finally {
      setBusy(false);
    }
  };

  return (
    <AuthCard
      title={isStaffPortal ? 'Staff Sign In' : isAdmin ? 'Admin Sign In' : 'Welcome Back'}
      subtitle={
        isStaffPortal
          ? 'Staff portal access. Use the email and password from your staff invitation.'
          : isAdmin
            ? 'Restricted administrator access. Use your administrator email and password.'
            : 'Sign in with your account to explore our future ecosystem.'
      }
      footer={
        isAdmin ? (
          <>
            <span className="flex flex-wrap items-center justify-center gap-x-3 gap-y-1.5">
              <Link href="/login" className="auth-link">Customer sign in</Link>
              <Link href={isStaffPortal ? '/admin/login' : '/staff/login'} className="auth-link">{isStaffPortal ? 'Admin sign in' : 'Staff sign in'}</Link>
              <Link href={isStaffPortal ? '/staff/signup' : '/admin/signup'} className="auth-link">{isStaffPortal ? 'Staff setup' : 'Admin signup'}</Link>
            </span>
          </>
        ) : (
          <>
            Don&apos;t have an account yet?{' '}
            <Link href={`/signup${target ? `?next=${encodeURIComponent(target)}` : ''}`} className="auth-link">Sign Up</Link>
            <span className="mt-2 block text-[11px] text-muted">
              Administrator or staff?{' '}
              <Link href="/admin/login" className="auth-link">Admin</Link> ·{' '}
              <Link href="/staff/login" className="auth-link">Staff</Link>
            </span>
          </>
        )
      }
    >
      {isAdmin && (
        <div className="mb-5 flex items-center gap-2 rounded-2xl border border-brand/25 bg-brand-soft/70 px-3.5 py-2.5 text-xs font-semibold text-brand">
          <ShieldCheck className="h-4 w-4 shrink-0" /> {isStaffPortal ? 'Staff portal · restricted access' : 'Administrator console · restricted access'}
        </div>
      )}
      {registered && !error && (
        <div className="mb-5">
          <Alert type="success">Your account is ready. Sign in with your email and password.</Alert>
        </div>
      )}
      {!isAdmin && <OAuthButtons next={target} />}
      <form onSubmit={submit} className="space-y-4">
        {error && <Alert>{error}</Alert>}
        <div>
          <label className="auth-label" htmlFor="login-email">Email</label>
          <div className="auth-field relative">
            <InputIcon icon={Mail} />
            <input
              id="login-email"
              type="email"
              className="auth-input auth-input-icon"
              placeholder="Enter your email here"
              value={email}
              onChange={(event) => setEmail(event.target.value)}
              autoComplete="email"
              required
              disabled={busy}
            />
          </div>
        </div>
        <div>
          <label className="auth-label" htmlFor="login-password">Password</label>
          <PasswordInput id="login-password" value={password} onChange={setPassword} autoComplete="current-password" disabled={busy} />
          <div className="mt-2 flex justify-end">
            <Link href={isAdmin ? '/forgot-password?staff=1' : '/forgot-password'} className="text-[11px] font-semibold text-brand transition hover:underline">
              Forgot Password?
            </Link>
          </div>
        </div>
        {requires2FA && (
          <div>
            <label className="auth-label" htmlFor="login-token">Authenticator code</label>
            <div className="auth-field relative">
              <ShieldCheck className="auth-icon" aria-hidden="true" />
              <input
                id="login-token"
                inputMode="numeric"
                pattern="[0-9 ]*"
                maxLength={7}
                className="auth-input auth-input-icon font-mono tracking-[0.3em]"
                placeholder="000000"
                value={token}
                onChange={(event) => setToken(event.target.value.replace(/[^\d]/g, '').slice(0, 6))}
                autoComplete="one-time-code"
                required
                disabled={busy}
              />
            </div>
            <p className="mt-2 text-[11px] text-muted">Enter the 6-digit code from your authenticator app.</p>
          </div>
        )}
        <label className="flex cursor-pointer items-center gap-2.5 text-[12px] text-muted">
          <input type="checkbox" checked={remember} onChange={(event) => setRemember(event.target.checked)} className="auth-checkbox" disabled={busy} />
          Remember me on this device
        </label>
        <button type="submit" className="auth-primary" disabled={busy}>
          {busy ? (
            <><Loader2 className="h-4 w-4 animate-spin" /> Signing in…</>
          ) : (
            <>{requires2FA ? 'Verify and sign in' : 'Sign In Now'} <ArrowRight className="h-4 w-4" /></>
          )}
        </button>
      </form>
      <p className="mt-5 flex items-center justify-center gap-1.5 text-center text-[11px] leading-relaxed text-muted">
        <ShieldCheck className="h-3.5 w-3.5 shrink-0 text-brand" />
        {isAdmin ? 'Encrypted session, rate-limited sign-in and logged access.' : 'Secure session with rate-limited sign-in.'}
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
  const [acceptedTerms, setAcceptedTerms] = useState(false);
  const [otp, setOtp] = useState('');
  const [stage, setStage] = useState<'form' | 'otp'>('form');
  const [info, setInfo] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [cooldown, setCooldown] = useCooldown(0);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const target = safeNext(next);

  const submit = async (event: FormEvent) => {
    event.preventDefault();
    if (busy) return;
    setError(null);
    if (stage === 'form' && password.length < 8) {
      setError('Use at least 8 characters for your password.');
      return;
    }
    if (stage === 'form' && password !== confirm) {
      setError('The two passwords do not match.');
      return;
    }
    if (stage === 'form' && !acceptedTerms) {
      setError('Please accept the Terms of Service and Privacy Policy to continue.');
      return;
    }
    setBusy(true);
    try {
      if (stage === 'form') {
        const response = await fetch('/api/auth/register', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ name, email, password, currency, referralCode: referralCode?.trim() || undefined }),
        });
        const body = await response.json().catch(() => null);
        if (!response.ok || !body?.ok) {
          setError(body?.error || 'Could not create your account. Please try again.');
          return;
        }
        if (body.data.registered) {
          // Verification is switched off on the server: the session is already created, go straight in.
          window.location.assign(body.data.redirect || '/dashboard');
          return;
        }
        if (body.data.otpRequired && body.data.sent === false) {
          // Neutral response for an existing account: never reveal whether the email is registered.
          setNotice('If this email is new, check it for next steps. If you already have an account, sign in or reset your password.');
          return;
        }
        setStage('otp');
        setOtp('');
        setCooldown(Number(body.data.retryAfterSeconds ?? 0));
        setInfo(`We sent a 6-digit verification code to ${email}.`);
        return;
      }
      const response = await fetch('/api/auth/verify-otp', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ email, code: otp, purpose: 'REGISTER' }),
      });
      const body = await response.json().catch(() => null);
      if (!response.ok || !body?.ok) {
        setError(body?.error || 'That code is not valid. Try again.');
        return;
      }
      window.location.assign(target || body.data.redirect || '/dashboard');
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
        title="Verify Your Email"
        subtitle={`Enter the 6-digit code sent to ${email} to activate your Swappy account.`}
        footer={
          <button type="button" onClick={() => { setStage('form'); setError(null); }} className="auth-link inline-flex items-center gap-1">
            <ArrowLeft className="h-3.5 w-3.5" /> Change details
          </button>
        }
      >
        <form onSubmit={submit} className="space-y-4">
          {error && <Alert>{error}</Alert>}
          {info && !error && <Alert type="info">{info}</Alert>}
          <OtpField id="reg-otp" value={otp} onChange={setOtp} disabled={busy} />
          <button type="submit" className="auth-primary" disabled={busy || otp.length !== 6}>
            {busy ? <><Loader2 className="h-4 w-4 animate-spin" /> Verifying…</> : <>Verify email and create account <ArrowRight className="h-4 w-4" /></>}
          </button>
          <div className="text-center text-xs">
            <button
              type="button"
              disabled={busy || cooldown > 0}
              onClick={() => void resend()}
              className={cn('font-semibold', cooldown > 0 || busy ? 'cursor-not-allowed text-muted' : 'auth-link')}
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
      title="Create Account"
      subtitle="Join Swappy Hosting and launch your first server in minutes."
      footer={
        <>
          Already have an account?{' '}
          <Link href={`/login${target ? `?next=${encodeURIComponent(target)}` : ''}`} className="auth-link">Sign In</Link>
          <span className="mt-2 block text-[11px] text-muted">
            Administrator or staff?{' '}
            <Link href="/admin/login" className="auth-link">Admin</Link> ·{' '}
            <Link href="/staff/login" className="auth-link">Staff</Link>
          </span>
        </>
      }
    >
      <OAuthButtons next={next} />
      <form onSubmit={submit} className="space-y-4">
        {error && <Alert>{error}</Alert>}
        {notice && !error && <Alert type="info">{notice}</Alert>}
        <div>
          <label className="auth-label" htmlFor="reg-name">Full name</label>
          <div className="auth-field relative">
            <InputIcon icon={User} />
            <input id="reg-name" className="auth-input auth-input-icon" placeholder="Enter your full name" value={name} onChange={(event) => setName(event.target.value)} autoComplete="name" minLength={2} maxLength={80} required disabled={busy} />
          </div>
        </div>
        <div>
          <label className="auth-label" htmlFor="reg-email">Email</label>
          <div className="auth-field relative">
            <InputIcon icon={Mail} />
            <input id="reg-email" type="email" className="auth-input auth-input-icon" placeholder="Enter your email here" value={email} onChange={(event) => setEmail(event.target.value)} autoComplete="email" required disabled={busy} />
          </div>
        </div>
        <div>
          <label className="auth-label" htmlFor="reg-password">Password</label>
          <PasswordInput id="reg-password" value={password} onChange={setPassword} autoComplete="new-password" disabled={busy} />
          
        </div>
        <div>
          <label className="auth-label" htmlFor="reg-confirm">Confirm password</label>
          <PasswordInput id="reg-confirm" value={confirm} onChange={setConfirm} placeholder="Re-enter your password" autoComplete="new-password" disabled={busy} />
          {confirm && confirm !== password && <p className="mt-1.5 text-[11px] text-rose-600 dark:text-rose-300">Passwords do not match.</p>}
        </div>
        <label className="flex cursor-pointer items-start gap-2.5 rounded-2xl border border-line bg-elevated/40 px-3.5 py-3 text-[12px] leading-relaxed text-muted">
          <input
            type="checkbox"
            checked={acceptedTerms}
            onChange={(event) => setAcceptedTerms(event.target.checked)}
            className="auth-checkbox mt-0.5"
            disabled={busy}
            required
          />
          <span>
            I agree to the{' '}
            <Link href="/legal/terms" className="auth-link">Terms of Service</Link> and{' '}
            <Link href="/legal/privacy" className="auth-link">Privacy Policy</Link>.
          </span>
        </label>
        <button type="submit" className="auth-primary" disabled={busy}>
          {busy ? <><Loader2 className="h-4 w-4 animate-spin" /> Creating account…</> : <><UserPlus className="h-4 w-4" /> Create Account</>}
        </button>
      </form>
    </AuthCard>
  );
}

/* ----------------------------- FORGOT PASSWORD ---------------------------- */

export function ForgotForm() {
  const [email, setEmail] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [result, setResult] = useState<{ message: string } | null>(null);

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
      title="Forgot Password"
      subtitle="Enter your account email and we will send a secure reset link that expires in 60 minutes."
      footer={<Link href="/login" className="auth-link">Back to Sign In</Link>}
    >
      <form onSubmit={submit} className="space-y-4">
        {error && <Alert>{error}</Alert>}
        {result && (
          <Alert type="success">
            {result.message}
          </Alert>
        )}
        <div>
          <label className="auth-label" htmlFor="forgot-email">Email</label>
          <div className="auth-field relative">
            <InputIcon icon={Mail} />
            <input id="forgot-email" type="email" className="auth-input auth-input-icon" placeholder="Enter your email here" value={email} onChange={(event) => setEmail(event.target.value)} autoComplete="email" required disabled={busy} />
          </div>
        </div>
        <button type="submit" className="auth-primary" disabled={busy}>
          {busy ? <><Loader2 className="h-4 w-4 animate-spin" /> Sending…</> : <>Send Reset Link <ArrowRight className="h-4 w-4" /></>}
        </button>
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
    if (password.length < 8) {
      setError('Use at least 8 characters for your new password.');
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
      <AuthCard title="Password Updated" subtitle="Your password is changed. For your security, all existing sessions were signed out.">
        <button type="button" onClick={() => window.location.assign('/login')} className="auth-primary">
          Sign In With New Password <ArrowRight className="h-4 w-4" />
        </button>
      </AuthCard>
    );
  }

  return (
    <AuthCard
      title="Set New Password"
      subtitle="Choose a new password with at least 8 characters."
      footer={<Link href="/login" className="auth-link">Back to Sign In</Link>}
    >
      <form onSubmit={submit} className="space-y-4">
        {error && <Alert>{error}</Alert>}
        {!token && <Alert>This link is missing a reset token. Request a new link from the forgot password page.</Alert>}
        <div>
          <label className="auth-label" htmlFor="reset-password">New password</label>
          <PasswordInput id="reset-password" value={password} onChange={setPassword} autoComplete="new-password" disabled={busy} />
          
        </div>
        <div>
          <label className="auth-label" htmlFor="reset-confirm">Confirm new password</label>
          <PasswordInput id="reset-confirm" value={confirm} onChange={setConfirm} placeholder="Re-enter your new password" autoComplete="new-password" disabled={busy} />
          {confirm && confirm !== password && <p className="mt-1.5 text-[11px] text-rose-600 dark:text-rose-300">Passwords do not match.</p>}
        </div>
        <button type="submit" className="auth-primary" disabled={busy || !token}>
          {busy ? <><Loader2 className="h-4 w-4 animate-spin" /> Updating…</> : <>Update Password <ArrowRight className="h-4 w-4" /></>}
        </button>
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
      title={state === 'done' ? 'Email Verified' : state === 'error' ? 'Verification Problem' : 'Verifying Your Email'}
      subtitle={state === 'done' ? 'Your email address is confirmed. You can now place orders and receive notifications.' : state === 'working' ? 'This only takes a moment.' : 'Sign in to request a new verification code from your profile.'}
    >
      {state === 'working' && (
        <div className="auth-alert auth-alert-info">
          <Loader2 className="h-5 w-5 shrink-0 animate-spin text-brand" /> Checking your verification token…
        </div>
      )}
      {state === 'error' && <Alert>{error}</Alert>}
      {state === 'done' && (
        <div className="auth-alert auth-alert-success">
          <CheckCircle2 className="h-5 w-5 shrink-0 text-brand" /> Your account is ready.
        </div>
      )}
      <div className="mt-5 flex flex-col gap-2.5">
        {state === 'done' && (
          <button type="button" onClick={() => window.location.assign('/dashboard')} className="auth-primary">
            Open Dashboard <ArrowRight className="h-4 w-4" />
          </button>
        )}
        <Link href="/login" className="inline-flex h-12 w-full items-center justify-center rounded-[14px] border border-line bg-card text-sm font-bold text-ink transition hover:border-brand/40 hover:bg-elevated">
          Go to Sign In
        </Link>
      </div>
    </AuthCard>
  );
}

/* --------------------------- SHARED NOTICE CARD --------------------------- */

export function AuthNoticeCard({
  title,
  subtitle,
  tone = 'info',
  message,
  primaryHref,
  primaryLabel,
  secondaryHref,
  secondaryLabel,
}: {
  title: string;
  subtitle: ReactNode;
  tone?: 'info' | 'error' | 'success';
  message: ReactNode;
  primaryHref: string;
  primaryLabel: string;
  secondaryHref?: string;
  secondaryLabel?: string;
}) {
  return (
    <AuthCard title={title} subtitle={subtitle}>
      <Alert type={tone}>{message}</Alert>
      <div className="mt-5 flex flex-col gap-2.5">
        <Link href={primaryHref} className="auth-primary">
          {primaryLabel} <ArrowRight className="h-4 w-4" />
        </Link>
        {secondaryHref && secondaryLabel && (
          <Link href={secondaryHref} className="inline-flex h-12 w-full items-center justify-center rounded-[14px] border border-line bg-card text-sm font-bold text-ink transition hover:border-brand/40 hover:bg-elevated">
            {secondaryLabel}
          </Link>
        )}
      </div>
    </AuthCard>
  );
}

/* --------------------------- ADMIN SIGN UP -------------------------------- */

export function AdminSignupForm({ available }: { available: boolean }) {
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [confirm, setConfirm] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  if (!available) {
    return (
      <AuthNoticeCard
        title="Admin Sign Up"
        subtitle="Administrator accounts are protected and never created through public registration."
        tone="info"
        message="Initial administrator setup is already complete or not configured. Sign in with your administrator account, or ask a Super Admin for a one-time invitation."
        primaryHref="/admin/login"
        primaryLabel="Administrator sign in"
        secondaryHref="/staff/signup"
        secondaryLabel="Staff account setup"
      />
    );
  }

  const submit = async (event: FormEvent) => {
    event.preventDefault();
    if (busy) return;
    setError(null);
    if (password.length < 8) {
      setError('Use at least 8 characters for the initial password.');
      return;
    }
    if (password !== confirm) {
      setError('The two passwords do not match.');
      return;
    }
    setBusy(true);
    try {
      const response = await fetch('/api/auth/bootstrap-admin', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ email, password }),
      });
      const body = await response.json().catch(() => null);
      if (!response.ok || !body?.ok) {
        setError(body?.error || 'Could not provision the administrator account.');
        return;
      }
      window.location.assign(body.data?.redirect || '/admin/login?registered=1');
    } catch {
      setError('Could not reach the server. Check your connection and try again.');
    } finally {
      setBusy(false);
    }
  };

  return (
    <AuthCard
      title="Initial Admin Setup"
      subtitle="Provision the primary administrator from the secure server configuration."
      footer={
        <span className="flex flex-wrap items-center justify-center gap-x-3 gap-y-1.5">
          <Link href="/admin/login" className="auth-link">Admin sign in</Link>
          <Link href="/staff/signup" className="auth-link">Staff setup</Link>
          <Link href="/login" className="auth-link">Customer sign in</Link>
        </span>
      }
    >
      <div className="mb-5 flex items-center gap-2 rounded-2xl border border-brand/25 bg-brand-soft/70 px-3.5 py-2.5 text-xs font-semibold text-brand">
        <ShieldCheck className="h-4 w-4 shrink-0" /> One-time administrator provisioning · server controlled
      </div>
      <form onSubmit={submit} className="space-y-4">
        {error && <Alert>{error}</Alert>}
        <Alert type="info">Use the email and initial password configured by the site owner. The password is stored only as a secure hash. Change it after your first sign-in from Admin → Password &amp; security.</Alert>
        <div>
          <label className="auth-label" htmlFor="admin-signup-email">Administrator email</label>
          <div className="auth-field relative">
            <InputIcon icon={Mail} />
            <input id="admin-signup-email" type="email" className="auth-input auth-input-icon" placeholder="Enter the configured admin email" value={email} onChange={(event) => setEmail(event.target.value)} autoComplete="email" required disabled={busy} />
          </div>
        </div>
        <div>
          <label className="auth-label" htmlFor="admin-signup-password">Initial password</label>
          <PasswordInput id="admin-signup-password" value={password} onChange={setPassword} autoComplete="new-password" placeholder="Enter the initial password" disabled={busy} />
        </div>
        <div>
          <label className="auth-label" htmlFor="admin-signup-confirm">Confirm password</label>
          <PasswordInput id="admin-signup-confirm" value={confirm} onChange={setConfirm} placeholder="Re-enter the initial password" autoComplete="new-password" disabled={busy} />
          {confirm && confirm !== password && <p className="mt-1.5 text-[11px] text-rose-600 dark:text-rose-300">Passwords do not match.</p>}
        </div>
        <button type="submit" className="auth-primary" disabled={busy || !email || !password || !confirm}>
          {busy ? <><Loader2 className="h-4 w-4 animate-spin" /> Provisioning…</> : <><ShieldCheck className="h-4 w-4" /> Provision Administrator <ArrowRight className="h-4 w-4" /></>}
        </button>
      </form>
    </AuthCard>
  );
}

/* --------------------------- STAFF SIGN UP -------------------------------- */

const STAFF_SIGNUP_ROLES = [
  { key: 'SUPPORT', name: 'Support staff' },
  { key: 'BILLING', name: 'Billing staff' },
  { key: 'ADMIN', name: 'Administrator' },
  { key: 'SUPER_ADMIN', name: 'Super Admin' },
] as const;

export function StaffSignupForm() {
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [roleKey, setRoleKey] = useState('SUPPORT');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [result, setResult] = useState<{ email: string; delivered: boolean; providerError?: string } | null>(null);

  const submit = async (event: FormEvent) => {
    event.preventDefault();
    if (busy) return;
    setBusy(true);
    setError(null);
    setResult(null);
    try {
      const response = await fetch('/api/admin/admins/invite', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ name: name.trim(), email: email.trim(), roleKey }),
      });
      const body = await response.json().catch(() => null);
      if (!response.ok || !body?.ok) {
        setError(body?.error || 'Could not create the staff invitation.');
        return;
      }
      setResult(body.data);
      setName('');
      setEmail('');
    } catch {
      setError('Could not reach the server. Check your connection and try again.');
    } finally {
      setBusy(false);
    }
  };

  return (
    <AuthCard
      title="Create Staff Account"
      subtitle="Send a one-time invitation. The staff member sets their own password on the secure acceptance page."
      footer={
        <span className="flex flex-wrap items-center justify-center gap-x-3 gap-y-1.5">
          <Link href="/admin/team" className="auth-link">Team &amp; access</Link>
          <Link href="/staff/login" className="auth-link">Staff sign in</Link>
          <Link href="/admin/login" className="auth-link">Admin sign in</Link>
        </span>
      }
    >
      <div className="mb-5 flex items-center gap-2 rounded-2xl border border-brand/25 bg-brand-soft/70 px-3.5 py-2.5 text-xs font-semibold text-brand">
        <ShieldCheck className="h-4 w-4 shrink-0" /> Restricted to authorized Super Admins
      </div>
      <form onSubmit={submit} className="space-y-4">
        {error && <Alert>{error}</Alert>}
        {result && (
          <Alert type={result.delivered ? 'success' : 'info'}>
            {result.delivered
              ? `Invitation emailed to ${result.email}. It expires in 72 hours.`
              : `Invitation created for ${result.email}. Email was not sent${result.providerError ? ': the email provider did not accept it' : ''}.`}
          </Alert>
        )}
        <div>
          <label className="auth-label" htmlFor="staff-signup-name">Full name</label>
          <div className="auth-field relative">
            <InputIcon icon={User} />
            <input id="staff-signup-name" className="auth-input auth-input-icon" placeholder="Enter the staff member's full name" value={name} onChange={(event) => setName(event.target.value)} autoComplete="off" minLength={2} maxLength={100} required disabled={busy} />
          </div>
        </div>
        <div>
          <label className="auth-label" htmlFor="staff-signup-email">Work email</label>
          <div className="auth-field relative">
            <InputIcon icon={Mail} />
            <input id="staff-signup-email" type="email" className="auth-input auth-input-icon" placeholder="Enter the staff member's email" value={email} onChange={(event) => setEmail(event.target.value)} autoComplete="off" required disabled={busy} />
          </div>
        </div>
        <div>
          <label className="auth-label" htmlFor="staff-signup-role">Role</label>
          <select id="staff-signup-role" className="auth-input" value={roleKey} onChange={(event) => setRoleKey(event.target.value)} disabled={busy}>
            {STAFF_SIGNUP_ROLES.map((role) => <option key={role.key} value={role.key}>{role.name}</option>)}
          </select>
          <p className="mt-2 text-[11px] text-muted">Permissions follow the selected role. You can change the role or suspend the account later in Team &amp; access.</p>
        </div>
        <button type="submit" className="auth-primary" disabled={busy || name.trim().length < 2 || !email}>
          {busy ? <><Loader2 className="h-4 w-4 animate-spin" /> Sending invitation…</> : <><UserPlus className="h-4 w-4" /> Send Staff Invitation <ArrowRight className="h-4 w-4" /></>}
        </button>
      </form>
    </AuthCard>
  );
}
