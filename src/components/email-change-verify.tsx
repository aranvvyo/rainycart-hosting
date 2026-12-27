'use client';

import Link from 'next/link';
import { useEffect, useState } from 'react';
import { ArrowRight, CheckCircle2, Loader2 } from 'lucide-react';
import { Button } from '@/components/ui';

/** Confirms a pending email change for the signed-in account. */
export function EmailChangeVerify({ token }: { token?: string | null }) {
  const [state, setState] = useState<'working' | 'done' | 'error'>(token ? 'working' : 'error');
  const [message, setMessage] = useState(token ? 'Confirming your new email address…' : 'This confirmation link is missing its token.');

  useEffect(() => {
    if (!token) return;
    let cancelled = false;
    (async () => {
      try {
        const response = await fetch('/api/account/email/confirm', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ token }),
        });
        const body = await response.json().catch(() => null);
        if (cancelled) return;
        if (!response.ok || !body?.ok) {
          setMessage(body?.error || 'This confirmation link is invalid or has expired.');
          setState('error');
          return;
        }
        setMessage(body.data.message);
        setState('done');
      } catch {
        if (cancelled) return;
        setMessage('Could not reach the server. Check your connection and try again.');
        setState('error');
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [token]);

  return (
    <div className="card-base p-6 sm:p-8">
      <h1 className="font-display text-[28px] font-extrabold tracking-[-0.035em] text-ink">Email change</h1>
      <p className="mt-2 text-sm leading-relaxed text-muted">{message}</p>
      <div className="mt-6">
        {state === 'working' && (
          <div className="flex items-center gap-3 rounded-xl border border-line bg-elevated/50 px-4 py-4 text-sm text-muted">
            <Loader2 className="h-5 w-5 animate-spin text-brand" /> Checking your confirmation token…
          </div>
        )}
        {state === 'error' && (
          <p className="rounded-xl border border-danger/30 bg-danger/10 px-4 py-3 text-sm text-danger" role="alert">{message}</p>
        )}
        {state === 'done' && (
          <div className="flex items-center gap-3 rounded-xl border border-brand/30 bg-brand-soft px-4 py-4 text-sm font-semibold text-ink">
            <CheckCircle2 className="h-5 w-5 text-brand" /> Your sign-in email is now updated.
          </div>
        )}
      </div>
      <div className="mt-5 flex flex-col gap-2.5">
        {state === 'done' && (
          <Button onClick={() => (window.location.href = '/dashboard/profile')} size="lg" className="w-full">
            Back to profile <ArrowRight className="h-4 w-4" />
          </Button>
        )}
        <Link href={state === 'done' ? '/dashboard/profile' : '/login?next=/dashboard/profile'} className="inline-flex h-11 w-full items-center justify-center rounded-xl border border-line bg-card text-sm font-bold text-ink transition hover:border-brand/40">
          {state === 'done' ? 'Open profile' : 'Sign in to continue'}
        </Link>
      </div>
    </div>
  );
}
