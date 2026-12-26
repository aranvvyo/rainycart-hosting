'use client';

import { useEffect, useRef, useState, type ReactNode } from 'react';
import { cn } from '@/lib/utils';

function prefersReducedMotion(): boolean {
  return typeof window !== 'undefined' && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
}

/** Staggered reveal for cards, stats and lists. Animates once when the group enters the viewport. */
export function Stagger({
  children,
  className,
  selector = '[data-stagger]',
  y = 18,
  duration = 650,
  gap = 70,
  delay = 0,
  threshold = 0.08,
}: {
  children: ReactNode;
  className?: string;
  selector?: string;
  y?: number;
  duration?: number;
  gap?: number;
  delay?: number;
  threshold?: number;
}) {
  const ref = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const root = ref.current;
    if (!root || prefersReducedMotion()) return;
    let cancelled = false;
    let observer: IntersectionObserver | null = null;
    let cleanup: (() => void) | undefined;

    const elements = Array.from(root.querySelectorAll<HTMLElement>(selector));
    if (elements.length === 0) return;
    elements.forEach((el) => {
      el.style.opacity = '0';
      el.style.willChange = 'transform, opacity';
    });

    import('animejs').then(({ animate, stagger }) => {
      if (cancelled) return;
      observer = new IntersectionObserver(
        (entries) => {
          if (!entries.some((entry) => entry.isIntersecting)) return;
          observer?.disconnect();
          const animation = animate(elements, {
            opacity: [0, 1],
            translateY: [y, 0],
            duration,
            delay: stagger(gap, { start: delay }),
            ease: 'out(3)',
            onComplete: () => {
              elements.forEach((el) => {
                el.style.opacity = '';
                el.style.willChange = '';
              });
            },
          });
          cleanup = () => animation.pause();
        },
        { threshold }
      );
      observer.observe(root);
    });

    return () => {
      cancelled = true;
      observer?.disconnect();
      cleanup?.();
    };
  }, [selector, y, duration, gap, delay, threshold]);

  return (
    <div ref={ref} className={className}>
      {children}
    </div>
  );
}

/** Animated number that counts up when it scrolls into view. */
export function CountUp({
  value,
  duration = 1500,
  decimals = 0,
  prefix = '',
  suffix = '',
  className,
}: {
  value: number;
  duration?: number;
  decimals?: number;
  prefix?: string;
  suffix?: string;
  className?: string;
}) {
  const ref = useRef<HTMLSpanElement>(null);
  const [started, setStarted] = useState(false);

  useEffect(() => {
    if (prefersReducedMotion()) return;
    const el = ref.current;
    if (!el) return;
    let cancelled = false;
    let observer: IntersectionObserver | null = null;
    let cleanup: (() => void) | undefined;
    observer = new IntersectionObserver(
      (entries) => {
        if (!entries.some((e) => e.isIntersecting)) return;
        observer?.disconnect();
        import('animejs').then(({ animate }) => {
          if (cancelled) return;
          const counter = { value: 0 };
          const animation = animate(counter, {
            value,
            duration,
            ease: 'out(3)',
            onUpdate: () => {
              if (el) el.textContent = `${prefix}${counter.value.toFixed(decimals)}${suffix}`;
            },
            onComplete: () => {
              if (el) el.textContent = `${prefix}${value.toFixed(decimals)}${suffix}`;
            },
          });
          setStarted(true);
          cleanup = () => animation.pause();
        });
      },
      { threshold: 0.4 }
    );
    observer.observe(el);
    return () => {
      cancelled = true;
      observer?.disconnect();
      cleanup?.();
    };
  }, [value, duration, decimals, prefix, suffix]);

  return (
    <span ref={ref} className={className} data-countup-started={started || undefined}>
      {started ? `${prefix}${value.toFixed(decimals)}${suffix}` : `${prefix}${value.toFixed(decimals)}${suffix}`}
    </span>
  );
}

/**
 * Pointer spotlight that follows the cursor over a card using CSS variables only.
 * No React re-renders, no layout work, disabled under prefers-reduced-motion and on touch.
 */
export function SpotlightCard({ children, className }: { children: ReactNode; className?: string }) {
  const ref = useRef<HTMLElement>(null);
  const onMove = (event: React.PointerEvent<HTMLElement>) => {
    if (event.pointerType !== 'mouse') return;
    const el = ref.current;
    if (!el) return;
    const rect = el.getBoundingClientRect();
    el.style.setProperty('--spot-x', `${event.clientX - rect.left}px`);
    el.style.setProperty('--spot-y', `${event.clientY - rect.top}px`);
  };
  return (
    <article ref={ref} data-stagger onPointerMove={onMove} className={cn('spotlight-card', className)}>
      <span aria-hidden className="spotlight-overlay" />
      {children}
    </article>
  );
}

/** Subtle magnetic hover for primary CTAs. Pointer-only, interruptible and GPU-friendly. */
export function Magnetic({ children, className, strength = 10 }: { children: ReactNode; className?: string; strength?: number }) {
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const el = ref.current;
    if (!el || prefersReducedMotion() || !window.matchMedia('(hover: hover) and (pointer: fine)').matches) return;
    let active: { pause: () => void } | null = null;
    const onMove = (event: PointerEvent) => {
      const rect = el.getBoundingClientRect();
      const x = Math.max(-1, Math.min(1, ((event.clientX - (rect.left + rect.width / 2)) / (rect.width / 2)) * strength));
      const y = Math.max(-1, Math.min(1, ((event.clientY - (rect.top + rect.height / 2)) / (rect.height / 2)) * strength));
      import('animejs').then(({ animate }) => {
        active?.pause();
        active = animate(el, { translateX: x, translateY: y, duration: 260, ease: 'out(3)' });
      });
    };
    const reset = () => {
      import('animejs').then(({ animate }) => {
        active?.pause();
        active = animate(el, { translateX: 0, translateY: 0, duration: 650, ease: 'outElastic(1.2, 0.45)' });
      });
    };
    el.addEventListener('pointermove', onMove);
    el.addEventListener('pointerleave', reset);
    return () => {
      el.removeEventListener('pointermove', onMove);
      el.removeEventListener('pointerleave', reset);
      active?.pause();
    };
  }, [strength]);
  return (
    <div ref={ref} className={cn('inline-flex', className)}>
      {children}
    </div>
  );
}

/** Button-like tactile feedback: subtle squash/stretch + spring on pointer down/up. */
export function MotionPress({ children, className }: { children: ReactNode; className?: string }) {
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const el = ref.current;
    if (!el || prefersReducedMotion()) return;
    let active: { pause: () => void } | null = null;
    const onDown = () => {
      import('animejs').then(({ animate }) => {
        active?.pause();
        active = animate(el, { scale: [1, 0.965], duration: 120, ease: 'out(2)' });
      });
    };
    const onUp = () => {
      import('animejs').then(({ animate }) => {
        active?.pause();
        active = animate(el, { scale: [0.965, 1], duration: 520, ease: 'outElastic(1.2, 0.45)' });
      });
    };
    el.addEventListener('pointerdown', onDown);
    el.addEventListener('pointerup', onUp);
    el.addEventListener('pointerleave', onUp);
    return () => {
      el.removeEventListener('pointerdown', onDown);
      el.removeEventListener('pointerup', onUp);
      el.removeEventListener('pointerleave', onUp);
      active?.pause();
    };
  }, []);
  return (
    <div ref={ref} className={cn('inline-flex', className)}>
      {children}
    </div>
  );
}
