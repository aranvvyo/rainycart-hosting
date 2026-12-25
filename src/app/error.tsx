'use client';

import { useEffect } from 'react';
import Link from 'next/link';
import { AlertTriangle, RefreshCw } from 'lucide-react';

export default function GlobalError({ error, reset }: { error: Error & { digest?: string }; reset: () => void }) {
  useEffect(() => {
    console.error('[app error]', error);
  }, [error]);

  return (
    <div className="mx-auto flex min-h-[70vh] max-w-2xl flex-col items-center justify-center px-4 py-16 text-center">
      <span className="flex h-16 w-16 items-center justify-center rounded-2xl border border-warning/30 bg-warning/10 text-warning"><AlertTriangle className="h-8 w-8" /></span>
      <p className="mt-6 font-mono text-xs font-bold uppercase tracking-[0.2em] text-warning">Something went wrong</p>
      <h1 className="mt-3 font-display text-3xl font-extrabold tracking-[-0.04em] text-ink sm:text-4xl">We could not load this page.</h1>
      <p className="mt-4 max-w-md text-sm leading-relaxed text-muted">The error was logged on the server. This is usually temporary — try again. No payment or order is completed while an error is shown.</p>
      {error.digest && <p className="mt-2 font-mono text-[11px] text-muted">Reference: {error.digest}</p>}
      <div className="mt-7 flex flex-wrap justify-center gap-2">
        <button type="button" onClick={() => reset()} className="inline-flex h-11 items-center gap-2 rounded-xl bg-brand px-5 text-sm font-bold text-brand-ink transition hover:bg-brand-strong"><RefreshCw className="h-4 w-4" /> Try again</button>
        <Link href="/" className="inline-flex h-11 items-center rounded-xl border border-line bg-card px-5 text-sm font-bold text-ink transition hover:border-brand/40">Back to home</Link>
        <Link href="/dashboard/tickets/new" className="inline-flex h-11 items-center rounded-xl border border-line bg-card px-5 text-sm font-bold text-ink transition hover:border-brand/40">Contact support</Link>
      </div>
    </div>
  );
}
