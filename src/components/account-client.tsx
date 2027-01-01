'use client';

import { useRouter } from 'next/navigation';
import { useEffect, useState } from 'react';
import { Camera, CheckCircle2, Clock, Loader2, LogOut, Mail, Monitor, Moon, ShieldCheck, Smartphone, Sun, Trash2, Upload } from 'lucide-react';
import { useCurrency, useTheme } from '@/components/providers';
import { Badge, Button } from '@/components/ui';
import { CURRENCIES, CURRENCY_CODES, type CurrencyCode } from '@/lib/constants';
import { COMMON_TIMEZONES, MAX_IMAGE_BYTES } from '@/lib/media';
import { cn, initials } from '@/lib/utils';

async function send(url: string, method: string, body: unknown) {
  const response = await fetch(url, { method, headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) });
  const data = await response.json().catch(() => null);
  if (!response.ok || !data?.ok) throw new Error(data?.error || 'The request failed.');
  return data.data;
}

/* ------------------------------- Profile --------------------------------- */

export function ProfileForm({ initial }: { initial: { name: string; displayName: string; timezone: string; phone: string; country: string; email: string } }) {
  const router = useRouter();
  const [form, setForm] = useState(initial);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<{ ok: boolean; text: string } | null>(null);
  const zones = (COMMON_TIMEZONES as readonly string[]).includes(form.timezone) ? COMMON_TIMEZONES : ([form.timezone, ...COMMON_TIMEZONES] as readonly string[]);

  const submit = async (event: React.FormEvent) => {
    event.preventDefault();
    setBusy(true);
    setMessage(null);
    try {
      await send('/api/account/preferences', 'PATCH', { name: form.name, displayName: form.displayName, timezone: form.timezone, phone: form.phone, country: form.country });
      setMessage({ ok: true, text: 'Profile saved.' });
      router.refresh();
    } catch (error) {
      setMessage({ ok: false, text: error instanceof Error ? error.message : 'Could not save profile.' });
    } finally {
      setBusy(false);
    }
  };

  return (
    <form onSubmit={(event) => void submit(event)} className="card-base p-5 sm:p-6">
      <h2 className="font-display text-base font-bold text-ink">Personal details</h2>
      <p className="mt-1 text-xs text-muted">Used on invoices and support tickets. Change your sign-in email from the Email address card.</p>
      <div className="mt-5 grid gap-4 sm:grid-cols-2">
        <div><label className="mb-1.5 block text-xs font-bold text-ink" htmlFor="profile-name">Full name</label><input id="profile-name" className="input-base" value={form.name} onChange={(event) => setForm({ ...form, name: event.target.value })} required minLength={2} maxLength={80} autoComplete="name" /></div>
        <div><label className="mb-1.5 block text-xs font-bold text-ink" htmlFor="profile-display-name">Display name (optional)</label><input id="profile-display-name" className="input-base" value={form.displayName} onChange={(event) => setForm({ ...form, displayName: event.target.value })} maxLength={60} autoComplete="nickname" placeholder="How we greet you in the dashboard" /></div>
        <div><label className="mb-1.5 block text-xs font-bold text-ink" htmlFor="profile-email">Email address</label><input id="profile-email" className="input-base opacity-70" value={form.email} disabled /></div>
        <div><label className="mb-1.5 flex items-center gap-1.5 text-xs font-bold text-ink" htmlFor="profile-timezone"><Clock className="h-3.5 w-3.5 text-brand" /> Timezone</label><select id="profile-timezone" className="input-base" value={form.timezone} onChange={(event) => setForm({ ...form, timezone: event.target.value })}>{zones.map((zone) => <option key={zone} value={zone}>{zone.replace(/_/g, ' ')}</option>)}</select><p className="mt-1 text-[10px] text-muted">Used to show your local time and renewal dates.</p></div>
        <div><label className="mb-1.5 block text-xs font-bold text-ink" htmlFor="profile-phone">Phone (optional)</label><input id="profile-phone" className="input-base" value={form.phone} onChange={(event) => setForm({ ...form, phone: event.target.value })} maxLength={30} autoComplete="tel" placeholder="+91 98765 43210" /></div>
        <div><label className="mb-1.5 block text-xs font-bold text-ink" htmlFor="profile-country">Country (optional)</label><input id="profile-country" className="input-base" value={form.country} onChange={(event) => setForm({ ...form, country: event.target.value })} maxLength={60} autoComplete="country-name" placeholder="India" /></div>
      </div>
      {message && <p className={cn('mt-4 rounded-xl border px-3.5 py-2.5 text-xs font-semibold', message.ok ? 'border-brand/30 bg-brand-soft text-brand' : 'border-danger/30 bg-danger/10 text-danger')} role="status">{message.text}</p>}
      <Button type="submit" size="md" className="mt-5" disabled={busy}>{busy ? <Loader2 className="h-4 w-4 animate-spin" /> : <CheckCircle2 className="h-4 w-4" />} {busy ? 'Saving…' : 'Save profile'}</Button>
    </form>
  );
}

/* ------------------------------ Avatar ----------------------------------- */

export function AvatarUploader({ name, initialUrl }: { name: string; initialUrl: string | null }) {
  const router = useRouter();
  const [preview, setPreview] = useState<string | null>(initialUrl);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [okMessage, setOkMessage] = useState<string | null>(null);

  const upload = async (file: File) => {
    setError(null);
    setOkMessage(null);
    if (!['image/jpeg', 'image/png', 'image/webp'].includes(file.type)) {
      setError('Only JPEG, PNG and WebP images are accepted.');
      return;
    }
    if (file.size > MAX_IMAGE_BYTES) {
      setError('Images must be 2 MB or smaller.');
      return;
    }
    setBusy(true);
    try {
      const form = new FormData();
      form.append('file', file);
      const response = await fetch('/api/account/avatar', { method: 'POST', body: form });
      const data = await response.json().catch(() => null);
      if (!response.ok || !data?.ok) throw new Error(data?.error || 'Could not upload the picture.');
      setPreview(data.data.avatarUrl);
      setOkMessage('Profile picture updated.');
      router.refresh();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not upload the picture.');
    } finally {
      setBusy(false);
    }
  };

  const remove = async () => {
    setBusy(true);
    setError(null);
    setOkMessage(null);
    try {
      await send('/api/account/avatar', 'DELETE', {});
      setPreview(null);
      setOkMessage('Profile picture removed.');
      router.refresh();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not remove the picture.');
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="card-base p-5 sm:p-6">
      <h2 className="flex items-center gap-2 font-display text-base font-bold text-ink"><Camera className="h-4 w-4 text-brand" /> Profile picture</h2>
      <p className="mt-1 text-xs leading-relaxed text-muted">JPEG, PNG or WebP up to 2 MB. Your picture is stored securely and visible only to you and support staff.</p>
      <div className="mt-4 flex flex-wrap items-center gap-4">
        <span className="flex h-20 w-20 shrink-0 items-center justify-center overflow-hidden rounded-2xl border border-line bg-brand-soft text-xl font-extrabold text-brand">
          {preview ? <img src={preview} alt="Your profile picture" width={96} height={96} loading="lazy" decoding="async" className="h-full w-full object-cover" /> : initials(name)}
        </span>
        <div className="flex min-w-0 flex-1 flex-col gap-2 sm:flex-row sm:flex-wrap sm:items-center">
          <label className={cn('inline-flex h-10 cursor-pointer items-center justify-center gap-2 rounded-xl border border-line bg-card px-3.5 text-xs font-bold text-ink transition hover:border-brand/40', busy && 'pointer-events-none opacity-60')}>
            <Upload className="h-4 w-4 text-brand" /> {busy ? 'Uploading…' : preview ? 'Change picture' : 'Upload picture'}
            <input type="file" accept="image/jpeg,image/png,image/webp" className="sr-only" disabled={busy} onChange={(event) => { const file = event.target.files?.[0]; if (file) void upload(file); event.target.value = ''; }} />
          </label>
          {preview && (
            <button type="button" onClick={() => void remove()} disabled={busy} className="inline-flex h-10 items-center justify-center gap-2 rounded-xl border border-danger/30 bg-danger/10 px-3.5 text-xs font-bold text-danger transition hover:bg-danger/15 disabled:opacity-60">
              {busy ? <Loader2 className="h-4 w-4 animate-spin" /> : <Trash2 className="h-4 w-4" />} Remove
            </button>
          )}
        </div>
      </div>
      {error && <p className="mt-3 rounded-xl border border-danger/30 bg-danger/10 px-3.5 py-2.5 text-xs font-semibold text-danger" role="alert">{error}</p>}
      {okMessage && <p className="mt-3 rounded-xl border border-brand/30 bg-brand-soft px-3.5 py-2.5 text-xs font-semibold text-brand" role="status">{okMessage}</p>}
    </div>
  );
}

/* --------------------------- Email change -------------------------------- */

export function EmailChangeForm({ email, pendingEmail }: { email: string; pendingEmail: string | null }) {
  const router = useRouter();
  const [newEmail, setNewEmail] = useState('');
  const [code, setCode] = useState('');
  const [stage, setStage] = useState<'email' | 'code'>(pendingEmail ? 'code' : 'email');
  const [sentTo, setSentTo] = useState(pendingEmail ?? '');
  const [cooldown, setCooldown] = useState(0);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<{ ok: boolean; text: string } | null>(null);

  useEffect(() => {
    if (cooldown <= 0) return;
    const timer = window.setInterval(() => setCooldown((current) => Math.max(0, current - 1)), 1000);
    return () => window.clearInterval(timer);
  }, [cooldown]);

  const start = async (target: string) => {
    setBusy(true);
    setMessage(null);
    try {
      const data = await send('/api/account/email', 'POST', { newEmail: target });
      setSentTo(data.pendingEmail || target);
      setStage('code');
      setCode('');
      setCooldown(60);
      setMessage({ ok: true, text: data.message });
      router.refresh();
    } catch (err) {
      const text = err instanceof Error ? err.message : 'Could not start the email change.';
      const wait = /wait (\d+) seconds/i.exec(text);
      if (wait?.[1]) setCooldown(Number(wait[1]));
      setMessage({ ok: false, text });
    } finally {
      setBusy(false);
    }
  };

  const submit = async (event: React.FormEvent) => {
    event.preventDefault();
    if (stage === 'email') {
      await start(newEmail.trim().toLowerCase());
      return;
    }
    setBusy(true);
    setMessage(null);
    try {
      const data = await send('/api/account/email/confirm', 'POST', { newEmail: sentTo, code: code.trim() });
      setCode('');
      setNewEmail('');
      setStage('email');
      setSentTo('');
      setMessage({ ok: true, text: data.message });
      router.refresh();
    } catch (err) {
      setMessage({ ok: false, text: err instanceof Error ? err.message : 'Could not confirm the email change.' });
    } finally {
      setBusy(false);
    }
  };

  return (
    <form onSubmit={(event) => void submit(event)} className="card-base p-5 sm:p-6">
      <h2 className="flex items-center gap-2 font-display text-base font-bold text-ink"><Mail className="h-4 w-4 text-brand" /> Email address</h2>
      <p className="mt-1 text-xs leading-relaxed text-muted">Current email: <strong className="text-ink">{email}</strong>. We send a 6-digit code to the new address. The change applies only after you enter that code.</p>
      {pendingEmail && stage === 'code' && (
        <p className="mt-3 rounded-xl border border-warning/30 bg-warning/10 px-3.5 py-2.5 text-xs font-semibold text-warning">Waiting for the code sent to <strong>{pendingEmail}</strong>. Your current email stays active until you enter it.</p>
      )}
      {stage === 'email' ? (
        <div className="mt-4 max-w-md">
          <label className="mb-1.5 block text-xs font-bold text-ink" htmlFor="email-new">New email address</label>
          <input id="email-new" type="email" className="input-base" value={newEmail} onChange={(event) => setNewEmail(event.target.value)} required autoComplete="email" placeholder="new@example.com" disabled={busy} />
          <p className="mt-2 text-[11px] text-muted">We also send a notice to your current address. Other devices are signed out after the change.</p>
        </div>
      ) : (
        <div className="mt-4 max-w-md space-y-3">
          <p className="text-xs text-muted">Enter the 6-digit code sent to <strong className="text-ink">{sentTo}</strong>.</p>
          <div>
            <label className="mb-1.5 block text-xs font-bold text-ink" htmlFor="email-code">Verification code</label>
            <input id="email-code" inputMode="numeric" autoComplete="one-time-code" maxLength={6} className="input-base font-mono tracking-[0.3em]" value={code} onChange={(event) => setCode(event.target.value.replace(/\D/g, '').slice(0, 6))} required disabled={busy} placeholder="000000" />
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <button type="button" disabled={busy || cooldown > 0 || !sentTo} onClick={() => void start(sentTo)} className={cn('text-xs font-semibold', cooldown > 0 || busy ? 'cursor-not-allowed text-muted' : 'text-brand underline')}>
              {cooldown > 0 ? `Resend code in ${cooldown}s` : 'Resend code'}
            </button>
            <button type="button" disabled={busy} onClick={() => { setStage('email'); setCode(''); setMessage(null); }} className="text-xs font-semibold text-muted underline">Use a different address</button>
          </div>
        </div>
      )}
      {message && (
        <p className={cn('mt-4 rounded-xl border px-3.5 py-2.5 text-xs font-semibold', message.ok ? 'border-brand/30 bg-brand-soft text-brand' : 'border-danger/30 bg-danger/10 text-danger')} role="status">
          {message.text}
        </p>
      )}
      <Button type="submit" size="md" className="mt-5" disabled={busy || (stage === 'code' && code.length !== 6)}>
        {busy ? <Loader2 className="h-4 w-4 animate-spin" /> : <Mail className="h-4 w-4" />} {busy ? 'Working…' : stage === 'email' ? 'Send code' : 'Confirm new email'}
      </Button>
    </form>
  );
}

/* --------------------------- Linked sign-in ------------------------------- */

export function AccountOAuthPanel({
  linked,
  hasPassword,
  notice,
}: {
  linked: { provider: string; email: string; createdAt: string }[];
  hasPassword: boolean;
  notice?: { ok: boolean; text: string } | null;
}) {
  const router = useRouter();
  const [busy, setBusy] = useState<string | null>(null);
  const [message, setMessage] = useState<{ ok: boolean; text: string } | null>(notice ?? null);
  const providers = [
    { key: 'google', label: 'Google' },
    { key: 'discord', label: 'Discord' },
  ] as const;

  const unlink = async (provider: string) => {
    setBusy(provider);
    setMessage(null);
    try {
      await send('/api/account/oauth/unlink', 'POST', { provider });
      setMessage({ ok: true, text: `${provider === 'google' ? 'Google' : 'Discord'} was unlinked from your account.` });
      router.refresh();
    } catch (err) {
      setMessage({ ok: false, text: err instanceof Error ? err.message : 'Could not unlink that sign-in method.' });
    } finally {
      setBusy(null);
    }
  };

  return (
    <div className="card-base p-5 sm:p-6">
      <h2 className="flex items-center gap-2 font-display text-base font-bold text-ink"><ShieldCheck className="h-4 w-4 text-brand" /> Sign-in methods</h2>
      <p className="mt-1 text-xs leading-relaxed text-muted">Link Google or Discord to sign in with one click. The provider email must be verified and match your account email. Staff and admin accounts always sign in with a password and two-factor authentication.</p>
      <div className="mt-4 space-y-2.5">
        {providers.map((provider) => {
          const identity = linked.find((item) => item.provider === provider.key);
          return (
            <div key={provider.key} className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-line bg-elevated/40 px-3.5 py-3">
              <div className="min-w-0">
                <p className="text-xs font-bold text-ink">{provider.label}</p>
                <p className="mt-0.5 truncate text-[11px] text-muted">{identity ? `Linked as ${identity.email}` : 'Not linked'}</p>
              </div>
              {identity ? (
                <button type="button" disabled={busy !== null} onClick={() => void unlink(provider.key)} className="inline-flex h-9 items-center justify-center gap-2 rounded-xl border border-danger/30 bg-danger/10 px-3 text-xs font-bold text-danger transition hover:bg-danger/15 disabled:opacity-60">
                  {busy === provider.key ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Trash2 className="h-3.5 w-3.5" />} Unlink
                </button>
              ) : (
                <a href={`/api/auth/oauth/${provider.key}/start?mode=link`} className="inline-flex h-9 items-center justify-center rounded-xl border border-line bg-card px-3 text-xs font-bold text-ink transition hover:border-brand/40">
                  Link {provider.label}
                </a>
              )}
            </div>
          );
        })}
      </div>
      {!hasPassword && (
        <p className="mt-3 rounded-xl border border-warning/30 bg-warning/10 px-3.5 py-2.5 text-xs font-semibold text-warning">Your account has no password yet. You cannot unlink your last sign-in method. Use Forgot Password to set a password first.</p>
      )}
      {message && (
        <p className={cn('mt-3 rounded-xl border px-3.5 py-2.5 text-xs font-semibold', message.ok ? 'border-brand/30 bg-brand-soft text-brand' : 'border-danger/30 bg-danger/10 text-danger')} role="status">
          {message.text}
        </p>
      )}
    </div>
  );
}

/* ---------------------------- Preferences -------------------------------- */

export function PreferencesForm() {
  const router = useRouter();
  const { theme, setTheme } = useTheme();
  const { currency, setCurrency, meta } = useCurrency();
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<string | null>(null);

  const changeCurrency = async (next: CurrencyCode) => {
    setCurrency(next);
    setBusy(true);
    setMessage(null);
    try {
      await send('/api/account/preferences', 'PATCH', { currency: next });
      setMessage(`Display currency saved as ${next}. Existing invoices keep their original currency.`);
      router.refresh();
    } catch (error) {
      setMessage(error instanceof Error ? error.message : 'Could not save display currency.');
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="space-y-6">
      <div className="card-base p-5 sm:p-6">
        <h2 className="font-display text-base font-bold text-ink">Appearance</h2>
        <p className="mt-1 text-xs leading-relaxed text-muted">Your theme is saved in this browser. The first visit follows your operating system preference.</p>
        <div className="mt-4 grid gap-3 sm:grid-cols-2">
          {(['dark', 'light'] as const).map((mode) => (
            <button key={mode} type="button" onClick={() => setTheme(mode)} className={cn('flex items-center gap-3 rounded-xl border p-4 text-left transition', theme === mode ? 'border-brand bg-brand-soft/50' : 'border-line bg-elevated/40 hover:border-brand/40')} aria-pressed={theme === mode}>
              <span className={cn('flex h-10 w-10 items-center justify-center rounded-xl border', theme === mode ? 'border-brand/30 bg-brand/15 text-brand' : 'border-line bg-elevated text-muted')}>{mode === 'dark' ? <Moon className="h-4 w-4" /> : <Sun className="h-4 w-4" />}</span>
              <span><span className="block text-sm font-bold text-ink capitalize">{mode} theme</span><span className="mt-0.5 block text-[11px] text-muted">{mode === 'dark' ? 'Deep black surfaces with neon green highlights' : 'Soft white surfaces with deep green actions'}</span></span>
            </button>
          ))}
        </div>
      </div>

      <div className="card-base p-5 sm:p-6">
        <h2 className="font-display text-base font-bold text-ink">Display currency</h2>
        <p className="mt-1 text-xs leading-relaxed text-muted">Prices across the site and dashboard display in this currency using the store&apos;s effective exchange rates. Settlement currency is always shown separately at checkout.</p>
        <div className="mt-4 grid gap-2 sm:grid-cols-2 lg:grid-cols-3">
          {CURRENCY_CODES.map((code) => (
            <button key={code} type="button" disabled={busy} onClick={() => void changeCurrency(code)} className={cn('flex items-center justify-between gap-2 rounded-xl border px-3.5 py-3 text-left transition disabled:opacity-60', currency === code ? 'border-brand bg-brand-soft/50' : 'border-line bg-elevated/40 hover:border-brand/40')} aria-pressed={currency === code}>
              <span><span className="block text-sm font-bold text-ink">{code} <span className="font-normal text-muted">{CURRENCIES[code].symbol}</span></span><span className="mt-0.5 block text-[11px] text-muted">{CURRENCIES[code].name}</span></span>
              {currency === code && (busy ? <Loader2 className="h-4 w-4 animate-spin text-brand" /> : <CheckCircle2 className="h-4 w-4 text-brand" />)}
            </button>
          ))}
        </div>
        <p className="mt-3 text-[11px] text-muted">Current selection: {meta.name} ({currency}). {meta.symbol} is used for new quotes and dashboards.</p>
        {message && <p className="mt-3 rounded-xl border border-brand/30 bg-brand-soft px-3.5 py-2.5 text-xs font-semibold text-brand" role="status">{message}</p>}
      </div>
    </div>
  );
}

/* ------------------------------ Password --------------------------------- */

export function PasswordForm() {
  const [form, setForm] = useState({ currentPassword: '', newPassword: '', confirm: '' });
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<{ ok: boolean; text: string } | null>(null);

  const submit = async (event: React.FormEvent) => {
    event.preventDefault();
    setMessage(null);
    if (form.newPassword !== form.confirm) {
      setMessage({ ok: false, text: 'New password and confirmation do not match.' });
      return;
    }
    setBusy(true);
    try {
      await send('/api/account/password', 'POST', { currentPassword: form.currentPassword, newPassword: form.newPassword });
      setForm({ currentPassword: '', newPassword: '', confirm: '' });
      setMessage({ ok: true, text: 'Password changed. All other sessions were signed out.' });
    } catch (error) {
      setMessage({ ok: false, text: error instanceof Error ? error.message : 'Could not change password.' });
    } finally {
      setBusy(false);
    }
  };

  return (
    <form onSubmit={(event) => void submit(event)} className="card-base p-5 sm:p-6">
      <h2 className="flex items-center gap-2 font-display text-base font-bold text-ink"><ShieldCheck className="h-4 w-4 text-brand" /> Change password</h2>
      <p className="mt-1 text-xs leading-relaxed text-muted">Use at least 8 characters. Choose a password that's easy for you to remember. Changing your password signs out every other session.</p>
      <div className="mt-5 grid gap-4 sm:grid-cols-3">
        <div><label className="mb-1.5 block text-xs font-bold text-ink" htmlFor="pw-current">Current password</label><input id="pw-current" type="password" className="input-base" value={form.currentPassword} onChange={(event) => setForm({ ...form, currentPassword: event.target.value })} required autoComplete="current-password" /></div>
        <div><label className="mb-1.5 block text-xs font-bold text-ink" htmlFor="pw-new">New password</label><input id="pw-new" type="password" className="input-base" value={form.newPassword} onChange={(event) => setForm({ ...form, newPassword: event.target.value })} required minLength={8} autoComplete="new-password" /></div>
        <div><label className="mb-1.5 block text-xs font-bold text-ink" htmlFor="pw-confirm">Confirm new password</label><input id="pw-confirm" type="password" className="input-base" value={form.confirm} onChange={(event) => setForm({ ...form, confirm: event.target.value })} required minLength={8} autoComplete="new-password" /></div>
      </div>
      {message && <p className={cn('mt-4 rounded-xl border px-3.5 py-2.5 text-xs font-semibold', message.ok ? 'border-brand/30 bg-brand-soft text-brand' : 'border-danger/30 bg-danger/10 text-danger')} role="status">{message.text}</p>}
      <Button type="submit" size="md" className="mt-5" disabled={busy}>{busy ? <Loader2 className="h-4 w-4 animate-spin" /> : <ShieldCheck className="h-4 w-4" />} {busy ? 'Updating…' : 'Update password'}</Button>
    </form>
  );
}

/* ----------------------------- Two-factor -------------------------------- */

export function TwoFactorPanel({ enabled, email }: { enabled: boolean; email: string }) {
  const router = useRouter();
  const [step, setStep] = useState<'idle' | 'setup' | 'disable'>('idle');
  const [setup, setSetup] = useState<{ secret: string; otpauthUrl: string } | null>(null);
  const [token, setToken] = useState('');
  const [password, setPassword] = useState('');
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<{ ok: boolean; text: string } | null>(null);

  const start = async () => {
    setBusy(true);
    setMessage(null);
    try {
      const data = await send('/api/auth/2fa/setup', 'POST', {});
      setSetup(data);
      setStep('setup');
    } catch (error) {
      setMessage({ ok: false, text: error instanceof Error ? error.message : 'Could not start 2FA setup.' });
    } finally {
      setBusy(false);
    }
  };

  const enable = async (event: React.FormEvent) => {
    event.preventDefault();
    setBusy(true);
    setMessage(null);
    try {
      await send('/api/auth/2fa/enable', 'POST', { token: token.trim() });
      setMessage({ ok: true, text: 'Two-factor authentication is now enabled.' });
      setStep('idle');
      setSetup(null);
      setToken('');
      router.refresh();
    } catch (error) {
      setMessage({ ok: false, text: error instanceof Error ? error.message : 'Could not enable 2FA.' });
    } finally {
      setBusy(false);
    }
  };

  const disable = async (event: React.FormEvent) => {
    event.preventDefault();
    setBusy(true);
    setMessage(null);
    try {
      await send('/api/auth/2fa/disable', 'POST', { password });
      setMessage({ ok: true, text: 'Two-factor authentication was disabled.' });
      setStep('idle');
      setPassword('');
      router.refresh();
    } catch (error) {
      setMessage({ ok: false, text: error instanceof Error ? error.message : 'Could not disable 2FA.' });
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="card-base p-5 sm:p-6">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h2 className="flex items-center gap-2 font-display text-base font-bold text-ink"><Smartphone className="h-4 w-4 text-brand" /> Two-factor authentication</h2>
          <p className="mt-1 max-w-xl text-xs leading-relaxed text-muted">Require a 6-digit code from an authenticator app (Google Authenticator, Aegis, 1Password) in addition to your password at sign-in.</p>
        </div>
        <Badge variant={enabled ? 'success' : 'neutral'}>{enabled ? 'Enabled' : 'Not enabled'}</Badge>
      </div>

      {message && <p className={cn('mt-4 rounded-xl border px-3.5 py-2.5 text-xs font-semibold', message.ok ? 'border-brand/30 bg-brand-soft text-brand' : 'border-danger/30 bg-danger/10 text-danger')} role="status">{message.text}</p>}

      {enabled ? (
        step === 'disable' ? (
          <form onSubmit={(event) => void disable(event)} className="mt-4 max-w-sm space-y-3">
            <p className="text-xs text-muted">Confirm your account password to disable two-factor authentication.</p>
            <input type="password" className="input-base" value={password} onChange={(event) => setPassword(event.target.value)} placeholder="Account password" required autoComplete="current-password" aria-label="Account password" />
            <div className="flex gap-2"><Button type="submit" variant="danger" size="md" disabled={busy}>{busy ? <Loader2 className="h-4 w-4 animate-spin" /> : <Trash2 className="h-4 w-4" />} Disable 2FA</Button><Button type="button" variant="secondary" size="md" onClick={() => setStep('idle')}>Cancel</Button></div>
          </form>
        ) : (
          <div className="mt-4"><Button type="button" variant="secondary" size="md" onClick={() => setStep('disable')}>Disable two-factor authentication</Button></div>
        )
      ) : step === 'setup' && setup ? (
        <div className="mt-4 space-y-4 rounded-xl border border-brand/25 bg-brand-soft/30 p-4">
          <ol className="list-decimal space-y-2 pl-4 text-xs leading-relaxed text-ink">
            <li>Open your authenticator app and add an account using the setup key below (time-based, 6 digits, SHA-1).</li>
            <li>Enter the current 6-digit code from the app to finish.</li>
          </ol>
          <div className="rounded-xl border border-line bg-card px-3.5 py-3">
            <p className="text-[10px] font-bold uppercase tracking-wider text-muted">Account</p>
            <p className="mt-0.5 text-xs text-ink">{email}</p>
            <p className="mt-3 text-[10px] font-bold uppercase tracking-wider text-muted">Setup key</p>
            <p className="mt-0.5 break-all font-mono text-sm font-bold tracking-wider text-ink">{setup.secret}</p>
            <a href={setup.otpauthUrl} className="mt-2 inline-block text-[11px] font-bold text-brand underline">Open in authenticator app</a>
          </div>
          <form onSubmit={(event) => void enable(event)} className="flex flex-wrap items-end gap-2">
            <div><label htmlFor="totp-token" className="mb-1.5 block text-xs font-bold text-ink">6-digit code</label><input id="totp-token" className="input-base w-40 font-mono tracking-[0.3em]" inputMode="numeric" autoComplete="one-time-code" maxLength={6} value={token} onChange={(event) => setToken(event.target.value.replace(/\D/g, ''))} required /></div>
            <Button type="submit" size="md" disabled={busy || token.length !== 6}>{busy ? <Loader2 className="h-4 w-4 animate-spin" /> : <CheckCircle2 className="h-4 w-4" />} Enable 2FA</Button>
            <Button type="button" variant="secondary" size="md" onClick={() => { setStep('idle'); setSetup(null); }}>Cancel</Button>
          </form>
        </div>
      ) : (
        <div className="mt-4"><Button type="button" size="md" onClick={() => void start()} disabled={busy}>{busy ? <Loader2 className="h-4 w-4 animate-spin" /> : <Smartphone className="h-4 w-4" />} {busy ? 'Preparing…' : 'Set up two-factor authentication'}</Button></div>
      )}
    </div>
  );
}

/* ------------------------------ Sessions --------------------------------- */

export interface SessionRow {
  id: string;
  ip: string | null;
  userAgent: string | null;
  createdAt: string;
  expiresAt: string;
  current: boolean;
}

export function SessionsManager({ sessions }: { sessions: SessionRow[] }) {
  const router = useRouter();
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const run = async (action: 'revoke-others' | 'revoke-session', sessionId?: string) => {
    setBusy(sessionId ?? action);
    setError(null);
    try {
      await send('/api/account/sessions', 'POST', { action, sessionId });
      router.refresh();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not update sessions.');
    } finally {
      setBusy(null);
    }
  };

  return (
    <div className="card-base overflow-hidden">
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-line px-5 py-4 sm:px-6">
        <div><h2 className="font-display text-base font-bold text-ink">Active sessions</h2><p className="mt-0.5 text-xs text-muted">Signed-in devices for this account. Sessions expire automatically after 30 days.</p></div>
        <Button type="button" variant="secondary" size="sm" onClick={() => void run('revoke-others')} disabled={busy !== null || sessions.filter((s) => !s.current).length === 0}><LogOut className="h-3.5 w-3.5" /> Sign out other devices</Button>
      </div>
      {error && <p className="mx-5 mt-3 rounded-lg border border-danger/30 bg-danger/10 px-3 py-2 text-xs font-semibold text-danger">{error}</p>}
      <div className="divide-y divide-line">
        {sessions.map((session) => (
          <div key={session.id} className="flex items-start gap-3 px-5 py-3.5 sm:px-6">
            <span className="mt-0.5 flex h-9 w-9 shrink-0 items-center justify-center rounded-xl border border-line bg-elevated text-muted"><Monitor className="h-4 w-4" /></span>
            <div className="min-w-0 flex-1">
              <p className="flex flex-wrap items-center gap-2 text-xs font-bold text-ink">{session.current ? 'This device' : 'Other device'} {session.current ? <Badge variant="success">Current</Badge> : <Badge variant="outline">Signed in</Badge>}</p>
              <p className="mt-1 truncate text-[11px] text-muted">{session.userAgent || 'Unknown browser'}</p>
              <p className="mt-0.5 text-[10px] text-muted">IP {session.ip || 'unknown'} · started {new Date(session.createdAt).toLocaleString('en-GB')} · expires {new Date(session.expiresAt).toLocaleDateString('en-GB')}</p>
            </div>
            {!session.current && <Button type="button" variant="danger" size="sm" onClick={() => void run('revoke-session', session.id)} disabled={busy !== null}>{busy === session.id ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <LogOut className="h-3.5 w-3.5" />} Sign out</Button>}
          </div>
        ))}
      </div>
    </div>
  );
}
