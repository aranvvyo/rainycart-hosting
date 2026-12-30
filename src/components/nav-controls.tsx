'use client';

import { Globe2, Moon, Sun, Check } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import { CURRENCIES, CURRENCY_CODES, type CurrencyCode } from '@/lib/constants';
import { useCurrency, useTheme } from '@/components/providers';
import { cn } from '@/lib/utils';

export function ThemeToggle({ className, withLabel = false }: { className?: string; withLabel?: boolean }) {
  const { toggleTheme } = useTheme();
  return (
    <button
      type="button"
      onClick={toggleTheme}
      aria-label="Switch color theme"
      title="Switch color theme"
      className={cn(
        'inline-flex h-10 items-center justify-center gap-2 rounded-xl border border-line bg-card text-muted transition-all hover:border-brand/40 hover:text-ink active:scale-95',
        withLabel ? 'px-3.5' : 'w-10',
        className
      )}
    >
      <Sun className="h-[17px] w-[17px] dark:hidden" strokeWidth={2} />
      <Moon className="hidden h-[17px] w-[17px] dark:block" strokeWidth={2} />
      {withLabel && <span className="text-sm font-semibold">Light / Dark</span>}
    </button>
  );
}

export function CurrencySelector({ className, compact = false }: { className?: string; compact?: boolean }) {
  const { currency, setCurrency } = useCurrency();
  if (compact) {
    return (
      <label className={cn('relative inline-flex items-center', className)}>
        <span className="sr-only">Display currency</span>
        <Globe2 className="pointer-events-none absolute left-3 h-4 w-4 text-muted" />
        <select
          value={currency}
          onChange={(event) => setCurrency(event.target.value as CurrencyCode)}
          className="h-10 cursor-pointer appearance-none rounded-xl border border-line bg-card pl-9 pr-7 text-sm font-bold text-ink transition hover:border-brand/40 focus:border-brand focus:outline-none focus:ring-2 focus:ring-brand/20"
        >
          {CURRENCY_CODES.map((code) => (
            <option key={code} value={code}>
              {code}
            </option>
          ))}
        </select>
        <svg viewBox="0 0 12 12" className="pointer-events-none absolute right-2.5 h-3 w-3 text-muted" fill="none" aria-hidden="true">
          <path d="M2.5 4.5 6 8l3.5-3.5" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" />
        </svg>
      </label>
    );
  }
  return (
    <CurrencyDropdown className={className} />
  );
}

function CurrencyDropdown({ className }: { className?: string }) {
  const { currency, setCurrency } = useCurrency();
  const [open, setOpen] = useState(false);
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!open) return;
    const onDocClick = (event: MouseEvent) => {
      if (ref.current && !ref.current.contains(event.target as Node)) setOpen(false);
    };
    const onKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape') setOpen(false);
    };
    document.addEventListener('mousedown', onDocClick);
    document.addEventListener('keydown', onKey);
    return () => {
      document.removeEventListener('mousedown', onDocClick);
      document.removeEventListener('keydown', onKey);
    };
  }, [open]);

  return (
    <div ref={ref} className={cn('relative', className)}>
      <button
        type="button"
        onClick={() => setOpen((value) => !value)}
        aria-haspopup="listbox"
        aria-expanded={open}
        aria-label={`Display currency: ${currency}`}
        className="inline-flex h-10 items-center gap-1.5 rounded-xl border border-line bg-card px-3 text-sm font-bold text-ink transition hover:border-brand/40 focus:border-brand focus:outline-none focus:ring-2 focus:ring-brand/20"
      >
        <Globe2 className="h-4 w-4 text-muted" strokeWidth={2} />
        <span>{CURRENCIES[currency].symbol}</span>
        <span>{currency}</span>
        <svg viewBox="0 0 12 12" className={cn('h-3 w-3 text-muted transition-transform', open && 'rotate-180')} fill="none" aria-hidden="true">
          <path d="M2.5 4.5 6 8l3.5-3.5" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" />
        </svg>
      </button>
      {open && (
        <div
          role="listbox"
          aria-label="Choose display currency"
          className="absolute left-0 sm:left-auto sm:right-0 z-50 mt-2 w-[min(15rem,calc(100vw-2rem))] sm:w-60 origin-top-left sm:origin-top-right animate-fade-up overflow-hidden rounded-2xl border border-line bg-card p-1.5 shadow-lift"
        >
          {CURRENCY_CODES.map((code) => (
            <button
              key={code}
              type="button"
              role="option"
              aria-selected={currency === code}
              onClick={() => {
                setCurrency(code);
                setOpen(false);
              }}
              className={cn(
                'flex w-full items-center gap-3 rounded-xl px-3 py-2.5 text-left text-sm transition-colors',
                currency === code ? 'bg-brand-soft text-ink' : 'text-muted hover:bg-elevated hover:text-ink'
              )}
            >
              <span className="flex h-8 w-8 items-center justify-center rounded-lg border border-line bg-surface text-sm font-bold text-ink">
                {CURRENCIES[code].symbol}
              </span>
              <span className="flex-1">
                <span className="block font-bold text-ink">{code}</span>
                <span className="block text-[11px] text-muted">{CURRENCIES[code].name}</span>
              </span>
              {currency === code && <Check className="h-4 w-4 text-brand" strokeWidth={2.4} />}
            </button>
          ))}
          <p className="px-3 pb-1 pt-2 text-[10px] leading-relaxed text-muted">
            Display rates include the configured FX margin. Invoices keep their transaction currency.
          </p>
        </div>
      )}
    </div>
  );
}
