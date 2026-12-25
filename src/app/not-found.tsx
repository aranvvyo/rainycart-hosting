import Link from 'next/link';
import { ArrowRight, Compass } from 'lucide-react';

export default function NotFound() {
  return (
    <div className="mx-auto flex min-h-[70vh] max-w-2xl flex-col items-center justify-center px-4 py-16 text-center">
      <span className="flex h-16 w-16 items-center justify-center rounded-2xl border border-brand/25 bg-brand-soft text-brand"><Compass className="h-8 w-8" /></span>
      <p className="mt-6 font-mono text-xs font-bold uppercase tracking-[0.2em] text-brand">Error 404</p>
      <h1 className="mt-3 font-display text-3xl font-extrabold tracking-[-0.04em] text-ink sm:text-4xl">This page took an unscheduled outage.</h1>
      <p className="mt-4 max-w-md text-sm leading-relaxed text-muted">The page you are looking for does not exist, moved, or belongs to another account. Check the address, or head back to a working page.</p>
      <div className="mt-7 flex flex-wrap justify-center gap-2">
        <Link href="/" className="inline-flex h-11 items-center gap-2 rounded-xl bg-brand px-5 text-sm font-bold text-brand-ink transition hover:bg-brand-strong">Back to home <ArrowRight className="h-4 w-4" /></Link>
        <Link href="/dashboard" className="inline-flex h-11 items-center rounded-xl border border-line bg-card px-5 text-sm font-bold text-ink transition hover:border-brand/40">Open dashboard</Link>
        <Link href="/pricing" className="inline-flex h-11 items-center rounded-xl border border-line bg-card px-5 text-sm font-bold text-ink transition hover:border-brand/40">View plans</Link>
      </div>
    </div>
  );
}
