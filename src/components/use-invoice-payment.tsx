'use client';

import { useCallback, useEffect, useRef, useState } from 'react';

export const PAYMENT_SOUND_PREF_KEY = 'rc_payment_sound';
export const PAYMENT_DETAILS_ID = 'invoice-payment-details';

function soundPreferenceEnabled(): boolean {
  try {
    return window.localStorage.getItem(PAYMENT_SOUND_PREF_KEY) !== '0';
  } catch {
    return true;
  }
}

/**
 * Plays a short, original, soft two-note confirmation chime with the Web Audio API.
 * No audio file or copyrighted music is used. Returns false when the browser blocks audio.
 * It never throws and never breaks the payment flow.
 */
export async function playPaymentChime(): Promise<boolean> {
  try {
    if (typeof window === 'undefined') return false;
    const AudioContextClass = window.AudioContext ?? (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (!AudioContextClass) return false;
    const context = new AudioContextClass();
    if (context.state === 'suspended') {
      await context.resume().catch(() => undefined);
    }
    if (context.state === 'suspended') {
      await context.close().catch(() => undefined);
      return false;
    }
    const now = context.currentTime;
    const master = context.createGain();
    master.gain.setValueAtTime(0.0001, now);
    master.gain.exponentialRampToValueAtTime(0.055, now + 0.03);
    master.gain.exponentialRampToValueAtTime(0.0001, now + 0.42);
    master.connect(context.destination);
    const notes = [
      { freq: 659.25, start: 0, duration: 0.2 },
      { freq: 880, start: 0.11, duration: 0.3 },
    ];
    for (const note of notes) {
      const oscillator = context.createOscillator();
      const gain = context.createGain();
      oscillator.type = 'sine';
      oscillator.frequency.setValueAtTime(note.freq, now + note.start);
      gain.gain.setValueAtTime(0.0001, now + note.start);
      gain.gain.exponentialRampToValueAtTime(0.9, now + note.start + 0.025);
      gain.gain.exponentialRampToValueAtTime(0.0001, now + note.start + note.duration);
      oscillator.connect(gain);
      gain.connect(master);
      oscillator.start(now + note.start);
      oscillator.stop(now + note.start + note.duration + 0.02);
    }
    window.setTimeout(() => {
      void context.close().catch(() => undefined);
    }, 700);
    return true;
  } catch {
    return false;
  }
}

/**
 * Invoice payment experience: smooth scroll to the rendered payment section, a one-time
 * highlight, and an optional sound that plays once per invoice creation interaction.
 * Scroll waits for the real section to exist and respects a sticky header offset.
 */
export function useInvoicePaymentExperience(options: { paymentId: string | null; active: boolean; targetId?: string }) {
  const { paymentId, active, targetId = PAYMENT_DETAILS_ID } = options;
  const [soundEnabled, setSoundEnabledState] = useState(true);
  const [highlight, setHighlight] = useState(false);
  const [soundBlocked, setSoundBlocked] = useState(false);
  const playedFor = useRef<string | null>(null);
  const scrolledFor = useRef<string | null>(null);

  useEffect(() => {
    setSoundEnabledState(soundPreferenceEnabled());
  }, []);

  const setSoundEnabled = useCallback((next: boolean) => {
    setSoundEnabledState(next);
    try {
      window.localStorage.setItem(PAYMENT_SOUND_PREF_KEY, next ? '1' : '0');
    } catch {
      /* storage may be unavailable */
    }
  }, []);

  useEffect(() => {
    if (!active || !paymentId) return;
    if (scrolledFor.current === paymentId) return;
    let cancelled = false;
    let attempts = 0;
    let timer: number | undefined;

    const tryScroll = () => {
      if (cancelled) return;
      const element = document.getElementById(targetId);
      if (!element) {
        attempts += 1;
        if (attempts < 40) timer = window.setTimeout(tryScroll, 50);
        return;
      }
      scrolledFor.current = paymentId;
      const reduceMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
      const top = element.getBoundingClientRect().top + window.scrollY - 88;
      window.scrollTo({ top: Math.max(0, top), behavior: reduceMotion ? 'auto' : 'smooth' });
      setHighlight(true);
      window.setTimeout(() => {
        if (!cancelled) setHighlight(false);
      }, 2600);

      if (playedFor.current !== paymentId) {
        playedFor.current = paymentId;
        if (soundPreferenceEnabled()) {
          void playPaymentChime().then((played) => {
            if (!cancelled && !played) setSoundBlocked(true);
          });
        }
      }
    };

    const frame = window.requestAnimationFrame(tryScroll);
    return () => {
      cancelled = true;
      window.cancelAnimationFrame(frame);
      if (timer) window.clearTimeout(timer);
    };
  }, [active, paymentId, targetId]);

  return { soundEnabled, setSoundEnabled, highlight, soundBlocked };
}
