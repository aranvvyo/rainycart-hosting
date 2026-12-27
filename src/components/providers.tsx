'use client';

import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from 'react';
import { CURRENCIES, CURRENCY_CODES, type CurrencyCode } from '@/lib/constants';
import { formatMoney } from '@/lib/format';

/* ------------------------------- Theme ---------------------------------- */

type ThemeContextValue = { theme: 'dark' | 'light'; toggleTheme: () => void; setTheme: (theme: 'dark' | 'light') => void };
const ThemeContext = createContext<ThemeContextValue | null>(null);

export function ThemeProvider({ children }: { children: ReactNode }) {
  const [theme, setThemeState] = useState<'dark' | 'light'>('dark');

  useEffect(() => {
    const stored = window.localStorage.getItem('rc_theme');
    const initial: 'dark' | 'light' =
      stored === 'light' || stored === 'dark' ? stored : window.matchMedia('(prefers-color-scheme: light)').matches ? 'light' : 'dark';
    setThemeState(initial);
    document.documentElement.classList.toggle('dark', initial === 'dark');
    document.documentElement.dataset.theme = initial;
  }, []);

  const applyTheme = useCallback((next: 'dark' | 'light') => {
    const root = document.documentElement;
    const reduceMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    if (!reduceMotion) {
      root.classList.add('theme-transition');
      window.setTimeout(() => root.classList.remove('theme-transition'), 400);
    }
    root.classList.toggle('dark', next === 'dark');
    root.dataset.theme = next;
    window.localStorage.setItem('rc_theme', next);
    document.querySelector('meta[name="theme-color"]')?.setAttribute('content', next === 'dark' ? '#080B0D' : '#F3F6F3');
  }, []);

  const setTheme = useCallback(
    (next: 'dark' | 'light') => {
      setThemeState(next);
      applyTheme(next);
    },
    [applyTheme]
  );

  const toggleTheme = useCallback(() => {
    setThemeState((current) => {
      const next = current === 'dark' ? 'light' : 'dark';
      applyTheme(next);
      return next;
    });
  }, [applyTheme]);

  return <ThemeContext.Provider value={{ theme, toggleTheme, setTheme }}>{children}</ThemeContext.Provider>;
}

export function useTheme() {
  const context = useContext(ThemeContext);
  if (!context) throw new Error('useTheme must be used inside ThemeProvider');
  return context;
}

/* ------------------------------ Currency -------------------------------- */

type Rates = Record<CurrencyCode, number>;

type CurrencyContextValue = {
  currency: CurrencyCode;
  rates: Rates;
  rate: number;
  setCurrency: (currency: CurrencyCode, options?: { persist?: boolean }) => void;
  format: (amount: number, options?: { currency?: CurrencyCode; decimals?: number }) => string;
  fromUsd: (amountUsd: number) => number;
  formatFromUsd: (amountUsd: number) => string;
  meta: (typeof CURRENCIES)[CurrencyCode];
};
const CurrencyContext = createContext<CurrencyContextValue | null>(null);

export function CurrencyProvider({
  children,
  initialCurrency,
  rates,
  isAuthenticated,
}: {
  children: ReactNode;
  initialCurrency: CurrencyCode;
  rates: Rates;
  isAuthenticated: boolean;
}) {
  const [currency, setCurrencyState] = useState<CurrencyCode>(initialCurrency);

  useEffect(() => {
    const stored = window.localStorage.getItem('rc_currency') as CurrencyCode | null;
    if (stored && CURRENCY_CODES.includes(stored)) {
      if (!isAuthenticated) setCurrencyState(stored);
      return;
    }
    if (!isAuthenticated) {
      // Guests in India default to INR; everyone else starts with USD.
      const locale = navigator.language || '';
      const timeZone = Intl.DateTimeFormat().resolvedOptions().timeZone || '';
      if (locale.toLowerCase().includes('en-in') || timeZone === 'Asia/Kolkata' || timeZone === 'Asia/Calcutta') {
        setCurrencyState('INR');
      }
    }
  }, [isAuthenticated]);

  const setCurrency = useCallback(
    (next: CurrencyCode, options?: { persist?: boolean }) => {
      if (!CURRENCY_CODES.includes(next)) return;
      setCurrencyState(next);
      window.localStorage.setItem('rc_currency', next);
      if (options?.persist !== false && isAuthenticated) {
        fetch('/api/account/preferences', {
          method: 'PATCH',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ currency: next }),
        }).catch(() => null);
      }
    },
    [isAuthenticated]
  );

  const value = useMemo<CurrencyContextValue>(() => {
    const rate = rates[currency] || 1;
    return {
      currency,
      rates,
      rate,
      setCurrency,
      format: (amount, options) => formatMoney(amount, options?.currency ?? currency, { decimals: options?.decimals }),
      fromUsd: (amountUsd) => Math.round(amountUsd * rate * 100) / 100,
      formatFromUsd: (amountUsd) => formatMoney(amountUsd * rate, currency),
      meta: CURRENCIES[currency],
    };
  }, [currency, rates, setCurrency]);

  return <CurrencyContext.Provider value={value}>{children}</CurrencyContext.Provider>;
}

export function useCurrency() {
  const context = useContext(CurrencyContext);
  if (!context) throw new Error('useCurrency must be used inside CurrencyProvider');
  return context;
}
