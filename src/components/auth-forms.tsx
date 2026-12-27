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
      <h1 className="font-display text-[30px] font-extrabold tracking-[-0.035em] text-white sm:text-[34px]">{title}</h1>
      <p className="mx-auto mt-2 max-w-[340px] text-[13px] leading-relaxed text-[#8fa9a8]">{subtitle}</p>
    </div>
  );
}

function AuthCard({ title, subtitle, children, footer }: { title: string; subtitle: ReactNode; children: ReactNode; footer?: ReactNode }) {
  return (
    <div className="auth-rise">
      <AuthHeader title={title} subtitle={subtitle} />
      <div className="auth-glass mt-6 rounded-[26px] p-5 sm:p-7">
        {children}
        {footer && <div className="mt-6 text-center text-[13px] text-[#8fa9a8]">{footer}</div>}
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
        className="absolute right-3 top-1/2 inline-flex h-8 w-8 -translate-y-1/2 items-center justify-center rounded-lg text-[#8fa9a8] transition hover:bg-white/[0.06] hover:text-white"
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
      <p className="mt-2 text-[11px] text-[#8fa9a8]">Enter the 6-digit code we emailed you. It expires in a few minutes.</p>
    </div>
  );
}

function DevOtp({ code }: { code?: string }) {
  if (!code) return null;
  return (
    <Alert type="info">
      <p className="font-semibold">Development mode: email delivery is not configured.</p>
      <p className="mt-1">Use this one-time code: <span className="font-mono text-base font-extrabold tracking-widest">{code}</span></p>
    </Alert>
  );
}

function safeNext(next?: string | null): string | null {
  if (!next) return null;
  if (!next.startsWith('/') || next.startsWith('//')) return null;
  return next;
}

/* --------------------------------- LOGIN ---------------------------------- */

export function LoginForm({ next, mode = 'customer', registered = false }: { next?: string | null; mode?: 'customer' | 'admin'; registered?: boolean }) {
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [remember, setRemember] = useState(true);
  const [token, setToken] = useState('');
  const [requires2FA, setRequires2FA] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const target = safeNext(next);
  const isAdmin = mode === 'admin';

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
      title={isAdmin ? 'Admin Sign In' : 'Welcome Back'}
      subtitle={isAdmin ? 'Restricted staff access. Use your administrator email and password.' : 'Sign in with your account to explore our future ecosystem.'}
      footer={
        isAdmin ? (
          <>
            Customer account?{' '}
            <Link href="/login" className="auth-link">Use customer sign in</Link>
          </>
        ) : (
          <>
            Don&apos;t have an account yet?{' '}
            <Link href={`/register${target ? `?next=${encodeURIComponent(target)}` : ''}`} className="auth-link">Sign Up</Link>
          </>
        )
      }
    >
      {isAdmin && (
        <div className="mb-5 flex items-center gap-2 rounded-2xl border border-[#00BB95]/25 bg-[#009B81]/10 px-3.5 py-2.5 text-xs font-semibold text-[#8ff5e0]">
          <ShieldCheck className="h-4 w-4 shrink-0" /> Administrator console · restricted access
        </div>
      )}
      {registered && !error && (
        <div className="mb-5">
          <Alert type="success">Your account is ready. Sign in with your email and password.</Alert>
        </div>
      )}
      <form onSubmit={submit} className="space-y-4">
        {error && <Alert>{error}</Alert>}
        {!isAdmin && (
          <div className="grid grid-cols-2 gap-1 rounded-2xl border border-white/[0.06] bg-white/[0.02] p-1" role="tablist" aria-label="Sign-in method">
            <span className="auth-tab auth-tab-active" role="tab" aria-selected="true">Email account</span>
            <button type="button" disabled className="auth-tab cursor-not-allowed opacity-45" title="Phone sign-in is not available yet">Phone number</button>
          </div>
        )}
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
            <Link href={isAdmin ? '/forgot-password?staff=1' : '/forgot-password'} className="text-[11px] font-semibold text-[#3fe0c2] transition hover:text-[#8ff5e0]">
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
            <p className="mt-2 text-[11px] text-[#8fa9a8]">Enter the 6-digit code from your authenticator app.</p>
          </div>
        )}
        <label className="flex cursor-pointer items-center gap-2.5 text-[12px] text-[#b9cfcc]">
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
      <p className="mt-5 flex items-center justify-center gap-1.5 text-center text-[11px] leading-relaxed text-[#6f8a8c]">
        <ShieldCheck className="h-3.5 w-3.5 shrink-0 text-[#00BB95]" />
        {isAdmin ? 'Encrypted session, rate-limited sign-in and logged access.' : 'Secure session with rate-limited sign-in.'}
      </p>
    </AuthCard>
  );
}

/* -------------------------------- REGISTER -------------------------------- */

function strengthScore(password: string) {
  if (!password) return 0;
  let score = 0;
  if (password.length >= 8) score += 1;
  if (password.length >= 12) score += 1;
  if (/[a-z]/.test(password) && /[A-Z]/.test(password)) score += 1;
  if (/\d/.test(password) && /[^A-Za-z0-9]/.test(password)) score += 1;
  return score;
}

function PasswordStrength({ password }: { password: string }) {
  const score = strengthScore(password);
  const labels = ['', 'Weak', 'Fair', 'Good', 'Strong'];
  const tones = ['bg-white/10', 'bg-rose-400', 'bg-amber-400', 'bg-[#00BB95]', 'bg-[#4df0d0]'];
  const longEnough = password.length >= 8;
  return (
    <div className="mt-2.5 space-y-2">
      <div className="grid grid-cols-4 gap-1.5" aria-hidden="true">
        {[1, 2, 3, 4].map((step) => (
          <span key={step} className={cn('h-1 rounded-full transition-colors duration-300', score >= step ? tones[score] : 'bg-white/10')} />
        ))}
      </div>
      <div className="flex items-center justify-between text-[11px] text-[#8fa9a8]">
        <span>Password strength</span>
        <span className={cn('font-semibold', score >= 3 ? 'text-[#4df0d0]' : score === 2 ? 'text-amber-300' : score === 1 ? 'text-rose-300' : 'text-[#6f8a8c]')}>
          {password ? labels[score] || 'Weak' : '—'}
        </span>
      </div>
      <ul className="space-y-1 text-[11px] text-[#8fa9a8]">
        <li className="flex items-center gap-1.5">
          {longEnough ? <CheckCircle2 className="h-3.5 w-3.5 text-[#00BB95]" /> : <span className="h-1.5 w-1.5 rounded-full bg-white/25" />}
          At least 8 characters
        </li>
        <li className="flex items-center gap-1.5">
          {password.length >= 12 ? <CheckCircle2 className="h-3.5 w-3.5 text-[#00BB95]" /> : <span className="h-1.5 w-1.5 rounded-full bg-white/25" />}
          12+ characters is stronger
        </li>
        <li className="flex items-center gap-1.5">
          {/[A-Za-z]/.test(password) && /[\d\W]/.test(password) ? <CheckCircle2 className="h-3.5 w-3.5 text-[#00BB95]" /> : <span className="h-1.5 w-1.5 rounded-full bg-white/25" />}
          Mix letters with numbers or symbols
        </li>
      </ul>
    </div>
  );
}

export function RegisterForm({ referralCode, next }: { referralCode?: string | null; next?: string | null }) {
  const { currency } = useCurrency();
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [confirm, setConfirm] = useState('');
  const [acceptedTerms, setAcceptedTerms] = useState(false);
  const [otp, setOtp] = useState('');
  const [stage, setStage] = useState<'form' | 'otp'>('form');
  const [devOtp, setDevOtp] = useState<string | undefined>();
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
          // Verification is switched off on the server: no code step. Show sign-in with a success note.
          const query = new URLSearchParams({ registered: '1' });
          if (target) query.set('next', target);
          window.location.assign(`/login?${query.toString()}`);
          return;
        }
        if (body.data.otpRequired && body.data.sent === false && !body.data.devOtp) {
          // Neutral response for an existing account: never reveal whether the email is registered.
          setNotice('If this email is new, check it for next steps. If you already have an account, sign in or reset your password.');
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
        title="Verify Your Email"
        subtitle={`Enter the 6-digit code sent to ${email} to activate your Swappy account.`}
        footer={
          <button type="button" onClick={() => { setStage('form'); setError(null); setDevOtp(undefined); }} className="auth-link inline-flex items-center gap-1">
            <ArrowLeft className="h-3.5 w-3.5" /> Change details
          </button>
        }
      >
        <form onSubmit={submit} className="space-y-4">
          {error && <Alert>{error}</Alert>}
          {info && !error && <Alert type="info">{info}</Alert>}
          <DevOtp code={devOtp} />
          <OtpField id="reg-otp" value={otp} onChange={setOtp} disabled={busy} />
          <button type="submit" className="auth-primary" disabled={busy || otp.length !== 6}>
            {busy ? <><Loader2 className="h-4 w-4 animate-spin" /> Verifying…</> : <>Verify email and create account <ArrowRight className="h-4 w-4" /></>}
          </button>
          <div className="text-center text-xs">
            <button
              type="button"
              disabled={busy || cooldown > 0}
              onClick={() => void resend()}
              className={cn('font-semibold', cooldown > 0 || busy ? 'cursor-not-allowed text-[#6f8a8c]' : 'auth-link')}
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
        </>
      }
    >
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
          <PasswordStrength password={password} />
        </div>
        <div>
          <label className="auth-label" htmlFor="reg-confirm">Confirm password</label>
          <PasswordInput id="reg-confirm" value={confirm} onChange={setConfirm} placeholder="Re-enter your password" autoComplete="new-password" disabled={busy} />
          {confirm && confirm !== password && <p className="mt-1.5 text-[11px] text-rose-300">Passwords do not match.</p>}
        </div>
        <label className="flex cursor-pointer items-start gap-2.5 rounded-2xl border border-white/[0.08] bg-white/[0.025] px-3.5 py-3 text-[12px] leading-relaxed text-[#a9c0be]">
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
      title="Forgot Password"
      subtitle="Enter your account email and we will send a secure reset link that expires in 60 minutes."
      footer={<Link href="/login" className="auth-link">Back to Sign In</Link>}
    >
      <form onSubmit={submit} className="space-y-4">
        {error && <Alert>{error}</Alert>}
        {result && (
          <Alert type="success">
            {result.message}
            {result.devResetUrl && (
              <>
                <p className="mt-2 font-semibold">Development mode: email delivery is not configured.</p>
                <a href={result.devResetUrl} className="auth-link mt-1 inline-block break-all">Open reset link</a>
              </>
            )}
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
          <PasswordStrength password={password} />
        </div>
        <div>
          <label className="auth-label" htmlFor="reset-confirm">Confirm new password</label>
          <PasswordInput id="reset-confirm" value={confirm} onChange={setConfirm} placeholder="Re-enter your new password" autoComplete="new-password" disabled={busy} />
          {confirm && confirm !== password && <p className="mt-1.5 text-[11px] text-rose-300">Passwords do not match.</p>}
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
          <Loader2 className="h-5 w-5 shrink-0 animate-spin text-[#3fe0c2]" /> Checking your verification token…
        </div>
      )}
      {state === 'error' && <Alert>{error}</Alert>}
      {state === 'done' && (
        <div className="auth-alert auth-alert-success">
          <CheckCircle2 className="h-5 w-5 shrink-0 text-[#3fe0c2]" /> Your account is ready.
        </div>
      )}
      <div className="mt-5 flex flex-col gap-2.5">
        {state === 'done' && (
          <button type="button" onClick={() => window.location.assign('/dashboard')} className="auth-primary">
            Open Dashboard <ArrowRight className="h-4 w-4" />
          </button>
        )}
        <Link href="/login" className="auth-primary !bg-none !border !border-white/10 !bg-white/[0.04] !text-white !shadow-none hover:!bg-white/[0.07]">
          Go to Sign In
        </Link>
      </div>
    </AuthCard>
  );
}
