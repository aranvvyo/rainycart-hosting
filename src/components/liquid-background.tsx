'use client';

import dynamic from 'next/dynamic';
import { useEffect, useState } from 'react';
import { usePathname } from 'next/navigation';

const LiquidBackgroundCanvas = dynamic(() => import('@/components/liquid-background-canvas'), {
  ssr: false,
  loading: () => null,
});

/**
 * Public pages only. The list is explicit so transactional routes in the
 * (public) route group (checkout) and account areas never get the background.
 */
function isPublicBackgroundPath(pathname: string | null): boolean {
  if (!pathname) return false;
  if (pathname === '/') return true;
  if (pathname === '/products' || pathname.startsWith('/products/')) return true;
  if (pathname === '/pricing') return true;
  if (pathname === '/partners' || pathname === '/partners/docs') return true;
  if (pathname.startsWith('/legal/')) return true;
  return false;
}

function prefersReducedMotion(): boolean {
  return window.matchMedia('(prefers-reduced-motion: reduce)').matches;
}

function isPhoneOrCoarsePointer(): boolean {
  return window.matchMedia('(max-width: 767px)').matches || window.matchMedia('(pointer: coarse)').matches;
}

function isStaticFallbackDevice(): boolean {
  if (isPhoneOrCoarsePointer()) return true;
  const cores = navigator.hardwareConcurrency;
  if (typeof cores === 'number' && cores <= 4) return true;
  return false;
}

function supportsWebGL(): boolean {
  try {
    const probe = document.createElement('canvas');
    const gl = probe.getContext('webgl') || probe.getContext('experimental-webgl');
    if (!gl) return false;
    const lose = (gl as WebGLRenderingContext).getExtension('WEBGL_lose_context');
    lose?.loseContext();
    return true;
  } catch {
    return false;
  }
}

export function LiquidBackground() {
  const pathname = usePathname();
  const active = isPublicBackgroundPath(pathname);
  const [useCanvas, setUseCanvas] = useState(false);

  useEffect(() => {
    if (!active) {
      setUseCanvas(false);
      return;
    }
    const update = () => {
      const canRender = !prefersReducedMotion() && !isStaticFallbackDevice() && supportsWebGL();
      setUseCanvas(canRender);
    };
    update();
    const motionQuery = window.matchMedia('(prefers-reduced-motion: reduce)');
    const coarseQuery = window.matchMedia('(pointer: coarse)');
    const narrowQuery = window.matchMedia('(max-width: 767px)');
    let resizeTimer = 0;
    const onResize = () => {
      window.clearTimeout(resizeTimer);
      resizeTimer = window.setTimeout(update, 150);
    };
    motionQuery.addEventListener('change', update);
    coarseQuery.addEventListener('change', update);
    narrowQuery.addEventListener('change', update);
    window.addEventListener('resize', onResize, { passive: true });
    return () => {
      window.clearTimeout(resizeTimer);
      motionQuery.removeEventListener('change', update);
      coarseQuery.removeEventListener('change', update);
      narrowQuery.removeEventListener('change', update);
      window.removeEventListener('resize', onResize);
    };
  }, [active]);

  if (!active) return null;

  return (
    <div className="liquid-bg" aria-hidden="true" data-liquid-bg="">
      <div className="liquid-bg-static">
        <span className="liquid-bg-shape liquid-bg-shape-a" />
        <span className="liquid-bg-shape liquid-bg-shape-b" />
      </div>
      {useCanvas ? <LiquidBackgroundCanvas /> : null}
    </div>
  );
}
