'use client';

import { useEffect, useMemo, useRef, useState } from 'react';
import { cn } from '@/lib/utils';

/**
 * Interactive 2.5D globe drawn on a canvas (no WebGL or extra dependencies).
 *
 * - Continents are rendered as a dotted land mask from a compact outline set.
 * - Only server locations that are really present in the catalog are plotted.
 * - Connection arcs appear only between real configured locations.
 * - Supports drag rotation, zoom buttons / Ctrl+wheel, marker selection, keyboard access,
 *   reduced motion and a text fallback when canvas is unavailable.
 */

export interface GlobeSpot {
  name: string;
  city: string;
  code: string;
  lat: number;
  lon: number;
}

const CITY_COORDS: Record<string, { lat: number; lon: number; code: string; city: string }> = {
  mumbai: { lat: 19.08, lon: 72.88, code: 'BOM', city: 'Mumbai' },
  singapore: { lat: 1.35, lon: 103.82, code: 'SIN', city: 'Singapore' },
  frankfurt: { lat: 50.11, lon: 8.68, code: 'FRA', city: 'Frankfurt' },
  london: { lat: 51.51, lon: -0.13, code: 'LHR', city: 'London' },
  'new york': { lat: 40.71, lon: -74.01, code: 'NYC', city: 'New York' },
  dallas: { lat: 32.78, lon: -96.8, code: 'DFW', city: 'Dallas' },
  tokyo: { lat: 35.68, lon: 139.69, code: 'TYO', city: 'Tokyo' },
  sydney: { lat: -33.87, lon: 151.21, code: 'SYD', city: 'Sydney' },
  paris: { lat: 48.86, lon: 2.35, code: 'PAR', city: 'Paris' },
  amsterdam: { lat: 52.37, lon: 4.9, code: 'AMS', city: 'Amsterdam' },
  toronto: { lat: 43.65, lon: -79.38, code: 'YYZ', city: 'Toronto' },
  dubai: { lat: 25.2, lon: 55.27, code: 'DXB', city: 'Dubai' },
  'los angeles': { lat: 34.05, lon: -118.24, code: 'LAX', city: 'Los Angeles' },
  seoul: { lat: 37.57, lon: 126.98, code: 'SEL', city: 'Seoul' },
  hong: { lat: 22.32, lon: 114.17, code: 'HKG', city: 'Hong Kong' },
  bangalore: { lat: 12.97, lon: 77.59, code: 'BLR', city: 'Bengaluru' },
  delhi: { lat: 28.61, lon: 77.21, code: 'DEL', city: 'Delhi' },
  warsaw: { lat: 52.23, lon: 21.01, code: 'WAW', city: 'Warsaw' },
  'são paulo': { lat: -23.55, lon: -46.63, code: 'GRU', city: 'São Paulo' },
  'sao paulo': { lat: -23.55, lon: -46.63, code: 'GRU', city: 'São Paulo' },
};

/** Maps real catalog location strings to coordinates. Unknown names are skipped, never guessed. */
export function spotsFromLocations(locations: string[]): GlobeSpot[] {
  const seen = new Set<string>();
  const spots: GlobeSpot[] = [];
  for (const raw of locations) {
    const key = raw.split(',')[0].trim().toLowerCase();
    const match = CITY_COORDS[key];
    if (!match || seen.has(match.code)) continue;
    seen.add(match.code);
    spots.push({ name: raw, city: match.city, code: match.code, lat: match.lat, lon: match.lon });
  }
  return spots;
}

/* Very small land outline set: enough to read as Earth, lightweight to test per dot. */
const LAND: [number, number][][] = [
  // North America
  [[-168, 66], [-140, 70], [-100, 73], [-80, 70], [-60, 60], [-55, 48], [-70, 42], [-80, 26], [-97, 18], [-105, 20], [-118, 32], [-125, 48], [-140, 60]],
  // Central America
  [[-97, 18], [-84, 15], [-77, 8], [-82, 8], [-92, 14], [-104, 19]],
  // South America
  [[-80, 10], [-60, 12], [-35, -5], [-38, -22], [-55, -35], [-68, -55], [-74, -50], [-72, -20], [-80, 0]],
  // Europe
  [[-10, 36], [-10, 60], [10, 70], [40, 68], [60, 55], [40, 45], [30, 40], [15, 38], [-5, 36]],
  // Africa
  [[-17, 35], [10, 37], [32, 32], [43, 12], [52, 10], [42, -12], [35, -28], [20, -35], [10, -5], [8, 5], [-17, 15]],
  // Asia
  [[30, 40], [60, 55], [100, 75], [140, 72], [170, 65], [180, 60], [140, 45], [130, 35], [122, 22], [110, 10], [100, 2], [95, 20], [75, 8], [60, 25], [45, 40]],
  // South-East Asia islands
  [[95, 5], [120, 0], [140, -5], [130, -8], [105, -6]],
  // Australia
  [[115, -20], [130, -12], [142, -10], [153, -28], [146, -39], [130, -32], [115, -35]],
  // Greenland
  [[-55, 60], [-20, 70], [-25, 82], [-60, 80]],
];

function insidePolygon(lon: number, lat: number, poly: [number, number][]): boolean {
  let inside = false;
  for (let i = 0, j = poly.length - 1; i < poly.length; j = i, i += 1) {
    const [xi, yi] = poly[i];
    const [xj, yj] = poly[j];
    const intersect = yi > lat !== yj > lat && lon < ((xj - xi) * (lat - yi)) / (yj - yi) + xi;
    if (intersect) inside = !inside;
  }
  return inside;
}

function isLand(lon: number, lat: number): boolean {
  if (lat < -70) return true; // Antarctica band
  for (const poly of LAND) if (insidePolygon(lon, lat, poly)) return true;
  return false;
}

const DEG = Math.PI / 180;
const LAND_DOTS: { lon: number; lat: number; size: number }[] = [];
const OCEAN_DOTS: { lon: number; lat: number }[] = [];
for (let lat = -78; lat <= 82; lat += 2.4) {
  for (let lon = -180; lon < 180; lon += 2.4) {
    if (isLand(lon, lat)) LAND_DOTS.push({ lon, lat, size: 1 });
    else if (Math.round(lat / 2.4) % 2 === 0 && Math.round(lon / 2.4) % 2 === 0) OCEAN_DOTS.push({ lon, lat });
  }
}

interface Vec3 { x: number; y: number; z: number }

function toVec(lat: number, lon: number): Vec3 {
  const phi = lat * DEG;
  const lambda = lon * DEG;
  return { x: Math.cos(phi) * Math.cos(lambda), y: Math.sin(phi), z: Math.cos(phi) * Math.sin(lambda) };
}

function rotate(v: Vec3, yaw: number, pitch: number): Vec3 {
  const cy = Math.cos(yaw);
  const sy = Math.sin(yaw);
  const x1 = v.x * cy - v.z * sy;
  const z1 = v.x * sy + v.z * cy;
  const cp = Math.cos(pitch);
  const sp = Math.sin(pitch);
  const y2 = v.y * cp - z1 * sp;
  const z2 = v.y * sp + z1 * cp;
  return { x: x1, y: y2, z: z2 };
}

function arcPoints(a: Vec3, b: Vec3): Vec3[] {
  const dot = Math.max(-1, Math.min(1, a.x * b.x + a.y * b.y + a.z * b.z));
  const omega = Math.acos(dot);
  const sinOmega = Math.sin(omega);
  const out: Vec3[] = [];
  const steps = 44;
  const lift = 0.12 + Math.min(0.28, omega * 0.22);
  for (let i = 0; i <= steps; i += 1) {
    const t = i / steps;
    let x: number;
    let y: number;
    let z: number;
    if (sinOmega < 1e-4) {
      x = a.x;
      y = a.y;
      z = a.z;
    } else {
      const k1 = Math.sin((1 - t) * omega) / sinOmega;
      const k2 = Math.sin(t * omega) / sinOmega;
      x = a.x * k1 + b.x * k2;
      y = a.y * k1 + b.y * k2;
      z = a.z * k1 + b.z * k2;
    }
    const bulge = 1 + lift * Math.sin(Math.PI * t);
    out.push({ x: x * bulge, y: y * bulge, z: z * bulge });
  }
  return out;
}

export function GlobeScene({
  locations,
  className,
  compact = false,
  interactive = true,
  ariaLabel,
}: {
  locations: string[];
  className?: string;
  compact?: boolean;
  interactive?: boolean;
  ariaLabel?: string;
}) {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const wrapRef = useRef<HTMLDivElement>(null);
  const [failed, setFailed] = useState(false);
  const [activeCode, setActiveCode] = useState<string | null>(null);
  const [hoverCode, setHoverCode] = useState<string | null>(null);
  const [zoomLabel, setZoomLabel] = useState('1.0×');

  const spots = useMemo(() => spotsFromLocations(locations), [locations]);
  const spotsRef = useRef<GlobeSpot[]>(spots);
  spotsRef.current = spots;
  const activeRef = useRef<string | null>(null);
  activeRef.current = activeCode;
  const hoverRef = useRef<string | null>(null);
  hoverRef.current = hoverCode;
  const zoomRef = useRef(1);
  const viewRef = useRef<{ yaw: number; pitch: number; vx: number }>({ yaw: -1.9, pitch: -0.32, vx: 0 });
  const dragRef = useRef({ active: false, moved: false, x: 0, y: 0, vx: 0 });
  const projectedRef = useRef<{ code: string; x: number; y: number; r: number }[]>([]);

  const setZoom = (next: number) => {
    const clamped = Math.max(0.85, Math.min(1.9, next));
    zoomRef.current = clamped;
    setZoomLabel(`${clamped.toFixed(1)}×`);
  };

  useEffect(() => {
    const canvas = canvasRef.current;
    const wrap = wrapRef.current;
    if (!canvas || !wrap) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) {
      setFailed(true);
      return;
    }

    const reduceMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    let width = 0;
    let height = 0;
    const resize = () => {
      const rect = wrap.getBoundingClientRect();
      width = Math.max(200, rect.width);
      height = Math.max(200, rect.height);
      const dpr = Math.min(2, window.devicePixelRatio || 1);
      canvas.width = Math.round(width * dpr);
      canvas.height = Math.round(height * dpr);
      canvas.style.width = `${width}px`;
      canvas.style.height = `${height}px`;
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    };
    resize();
    const observer = new ResizeObserver(resize);
    observer.observe(wrap);

    let raf = 0;
    let last = performance.now();
    let frameSkip = 0;

    const draw = (now: number) => {
      const dt = Math.min(0.05, (now - last) / 1000);
      last = now;
      frameSkip += 1;
      if (frameSkip % 2 === 1 && !dragRef.current.active) {
        raf = requestAnimationFrame(draw);
        return;
      }

      const view = viewRef.current;
      if (!reduceMotion && !dragRef.current.active) {
        view.yaw += dt * 0.1;
        view.vx *= 0.94;
        view.yaw += view.vx * dt;
      }
      view.pitch = Math.max(-0.85, Math.min(0.85, view.pitch));

      const zoom = zoomRef.current;
      const cx = width / 2;
      const cy = height / 2;
      const R = Math.min(width, height) * (compact ? 0.4 : 0.37) * zoom;
      const list = spotsRef.current;
      const projected: { code: string; x: number; y: number; r: number }[] = [];

      ctx.clearRect(0, 0, width, height);

      // Atmospheric halo
      const halo = ctx.createRadialGradient(cx, cy, R * 0.78, cx, cy, R * 1.38);
      halo.addColorStop(0, 'rgba(64, 214, 150, 0.2)');
      halo.addColorStop(0.45, 'rgba(34, 132, 110, 0.1)');
      halo.addColorStop(1, 'rgba(0, 0, 0, 0)');
      ctx.fillStyle = halo;
      ctx.beginPath();
      ctx.arc(cx, cy, R * 1.38, 0, Math.PI * 2);
      ctx.fill();

      // Sphere body
      const body = ctx.createRadialGradient(cx - R * 0.35, cy - R * 0.32, R * 0.1, cx, cy, R);
      body.addColorStop(0, 'rgba(18, 58, 48, 0.9)');
      body.addColorStop(0.55, 'rgba(6, 26, 24, 0.92)');
      body.addColorStop(1, 'rgba(2, 10, 12, 0.98)');
      ctx.fillStyle = body;
      ctx.beginPath();
      ctx.arc(cx, cy, R, 0, Math.PI * 2);
      ctx.fill();

      // Faint ocean grid dots
      ctx.fillStyle = 'rgba(90, 200, 180, 0.07)';
      for (const dot of OCEAN_DOTS) {
        const p = rotate(toVec(dot.lat, dot.lon), view.yaw, view.pitch);
        if (p.z <= 0.02) continue;
        ctx.beginPath();
        ctx.arc(cx + p.x * R, cy - p.y * R, 0.8, 0, Math.PI * 2);
        ctx.fill();
      }

      // Land dots
      for (const dot of LAND_DOTS) {
        const p = rotate(toVec(dot.lat, dot.lon), view.yaw, view.pitch);
        if (p.z <= 0.03) continue;
        const alpha = Math.min(0.95, 0.2 + p.z * 0.85);
        ctx.fillStyle = `rgba(86, 224, 178, ${alpha.toFixed(3)})`;
        const r = (0.8 + p.z * 0.85) * (R / 190);
        ctx.beginPath();
        ctx.arc(cx + p.x * R, cy - p.y * R, Math.max(0.6, r), 0, Math.PI * 2);
        ctx.fill();
      }

      // Connection arcs between real locations
      if (list.length >= 2) {
        const pairs: [number, number][] = [];
        for (let i = 0; i < list.length - 1; i += 1) pairs.push([i, i + 1]);
        if (list.length > 2) {
          pairs.push([0, list.length - 1]);
          pairs.push([0, Math.floor(list.length / 2)]);
        }
        const pulse = (now / 2200) % 1;
        for (const [ai, bi] of pairs) {
          const a = rotate(toVec(list[ai].lat, list[ai].lon), view.yaw, view.pitch);
          const b = rotate(toVec(list[bi].lat, list[bi].lon), view.yaw, view.pitch);
          const baseA = rotate(toVec(list[ai].lat, list[ai].lon), 0, 0);
          const baseB = rotate(toVec(list[bi].lat, list[bi].lon), 0, 0);
          const arc = arcPoints(baseA, baseB).map((v) => rotate(v, view.yaw, view.pitch));
          ctx.lineWidth = 1.1;
          ctx.strokeStyle = 'rgba(96, 226, 200, 0.34)';
          ctx.beginPath();
          let pen = false;
          for (const p of arc) {
            const sx = cx + p.x * R;
            const sy = cy - p.y * R;
            if (p.z < -0.05) {
              pen = false;
              continue;
            }
            if (pen) ctx.lineTo(sx, sy);
            else ctx.moveTo(sx, sy);
            pen = true;
          }
          ctx.stroke();

          if (!reduceMotion) {
            const t = pulse;
            const idx = Math.min(arc.length - 1, Math.floor(t * (arc.length - 1)));
            const p = arc[idx];
            if (p.z > 0) {
              const sx = cx + p.x * R;
              const sy = cy - p.y * R;
              const g = ctx.createRadialGradient(sx, sy, 0, sx, sy, 6);
              g.addColorStop(0, 'rgba(150, 255, 230, 0.95)');
              g.addColorStop(1, 'rgba(80, 230, 190, 0)');
              ctx.fillStyle = g;
              ctx.beginPath();
              ctx.arc(sx, sy, 6, 0, Math.PI * 2);
              ctx.fill();
            }
          }
          void a;
          void b;
        }
      }

      // Terminator shading + rim light
      const shade = ctx.createRadialGradient(cx - R * 0.4, cy - R * 0.35, R * 0.2, cx, cy, R);
      shade.addColorStop(0, 'rgba(255,255,255,0.06)');
      shade.addColorStop(0.55, 'rgba(0,0,0,0)');
      shade.addColorStop(1, 'rgba(0,0,0,0.55)');
      ctx.fillStyle = shade;
      ctx.beginPath();
      ctx.arc(cx, cy, R, 0, Math.PI * 2);
      ctx.fill();
      ctx.strokeStyle = 'rgba(110, 240, 200, 0.32)';
      ctx.lineWidth = 1.2;
      ctx.beginPath();
      ctx.arc(cx, cy, R, 0, Math.PI * 2);
      ctx.stroke();

      // Overflow clipper for markers/arcs outside sphere is not needed since z>0 projection stays inside.

      // Markers
      for (const spot of list) {
        const p = rotate(toVec(spot.lat, spot.lon), view.yaw, view.pitch);
        if (p.z <= 0) continue;
        const sx = cx + p.x * R;
        const sy = cy - p.y * R;
        const isActive = activeRef.current === spot.code || hoverRef.current === spot.code;
        projected.push({ code: spot.code, x: sx, y: sy, r: 16 });

        const pulseR = isActive ? 16 : 11;
        const glow = ctx.createRadialGradient(sx, sy, 0, sx, sy, pulseR);
        glow.addColorStop(0, isActive ? 'rgba(120, 255, 220, 0.95)' : 'rgba(80, 230, 190, 0.55)');
        glow.addColorStop(1, 'rgba(80, 230, 190, 0)');
        ctx.fillStyle = glow;
        ctx.beginPath();
        ctx.arc(sx, sy, pulseR, 0, Math.PI * 2);
        ctx.fill();

        ctx.fillStyle = isActive ? '#c9fff2' : '#63e6cf';
        ctx.strokeStyle = 'rgba(4, 20, 18, 0.9)';
        ctx.lineWidth = 2;
        ctx.beginPath();
        ctx.arc(sx, sy, isActive ? 6 : 4.2, 0, Math.PI * 2);
        ctx.fill();
        ctx.stroke();

        if (isActive) {
          ctx.strokeStyle = 'rgba(120, 255, 220, 0.55)';
          ctx.lineWidth = 1;
          ctx.beginPath();
          ctx.arc(sx, sy, 10 + (reduceMotion ? 0 : (now / 90) % 8), 0, Math.PI * 2);
          ctx.stroke();
        }
      }

      // Active label
      const activeSpot = list.find((spot) => spot.code === activeRef.current || spot.code === hoverRef.current);
      if (activeSpot) {
        const mark = projected.find((item) => item.code === activeSpot.code);
        if (mark) {
          const text = `${activeSpot.city} · ${activeSpot.code}`;
          ctx.font = '600 12px ui-sans-serif, system-ui, sans-serif';
          const textWidth = ctx.measureText(text).width;
          const boxW = textWidth + 20;
          const boxH = 28;
          let bx = mark.x + 14;
          let by = mark.y - 34;
          if (bx + boxW > width - 6) bx = mark.x - boxW - 14;
          if (by < 6) by = mark.y + 18;
          ctx.fillStyle = 'rgba(7, 24, 20, 0.94)';
          ctx.strokeStyle = 'rgba(90, 220, 190, 0.45)';
          ctx.lineWidth = 1;
          const r = 8;
          ctx.beginPath();
          ctx.moveTo(bx + r, by);
          ctx.arcTo(bx + boxW, by, bx + boxW, by + boxH, r);
          ctx.arcTo(bx + boxW, by + boxH, bx, by + boxH, r);
          ctx.arcTo(bx, by + boxH, bx, by, r);
          ctx.arcTo(bx, by, bx + boxW, by, r);
          ctx.closePath();
          ctx.fill();
          ctx.stroke();
          ctx.fillStyle = '#d9fff4';
          ctx.fillText(text, bx + 10, by + 18);
        }
      }

      projectedRef.current = projected;
      raf = requestAnimationFrame(draw);
    };
    raf = requestAnimationFrame(draw);

    return () => {
      cancelAnimationFrame(raf);
      observer.disconnect();
    };
  }, [compact]);

  const pointerPos = (event: React.PointerEvent<HTMLCanvasElement>) => {
    const rect = event.currentTarget.getBoundingClientRect();
    return { x: event.clientX - rect.left, y: event.clientY - rect.top };
  };

  const findMark = (x: number, y: number) => {
    let best: { code: string; d: number } | null = null;
    for (const mark of projectedRef.current) {
      const d = Math.hypot(mark.x - x, mark.y - y);
      if (d <= mark.r + 6 && (!best || d < best.d)) best = { code: mark.code, d };
    }
    return best?.code ?? null;
  };

  if (failed) {
    return (
      <div className={cn('flex h-full w-full flex-col items-center justify-center gap-2 rounded-2xl border border-[#1b3a2f] bg-[#05100d] p-6 text-center', className)} role="img" aria-label={ariaLabel ?? 'Configured server locations'}>
        <p className="text-xs font-bold uppercase tracking-[0.2em] text-[#63e6cf]">Global network</p>
        <p className="max-w-xs text-sm text-[#a9c4b9]">
          {spots.length > 0 ? spots.map((spot) => spot.name).join(' · ') : 'No server locations are configured yet.'}
        </p>
        <p className="text-[11px] text-[#6f8c80]">The interactive globe needs a browser with canvas support.</p>
      </div>
    );
  }

  return (
    <div ref={wrapRef} className={cn('relative h-full w-full select-none', className)}>
      <canvas
        ref={canvasRef}
        role="img"
        aria-label={
          ariaLabel ??
          (spots.length > 0
            ? `Interactive globe showing ${spots.length} configured server ${spots.length === 1 ? 'location' : 'locations'}: ${spots.map((spot) => spot.name).join(', ')}. Drag to rotate.`
            : 'Interactive globe. No server locations are configured in the catalog yet.')
        }
        tabIndex={interactive ? 0 : -1}
        className={cn('h-full w-full touch-none', interactive ? 'cursor-grab active:cursor-grabbing' : '')}
        onPointerDown={(event) => {
          if (!interactive) return;
          const pos = pointerPos(event);
          event.currentTarget.setPointerCapture(event.pointerId);
          dragRef.current = { active: true, moved: false, x: pos.x, y: pos.y, vx: 0 };
        }}
        onPointerMove={(event) => {
          if (!interactive) return;
          const pos = pointerPos(event);
          if (dragRef.current.active) {
            const dx = pos.x - dragRef.current.x;
            const dy = pos.y - dragRef.current.y;
            if (Math.abs(dx) + Math.abs(dy) > 2) dragRef.current.moved = true;
            viewRef.current.yaw += dx * 0.008;
            viewRef.current.pitch += dy * 0.006;
            dragRef.current.vx = dx * 0.35;
            dragRef.current.x = pos.x;
            dragRef.current.y = pos.y;
          } else {
            const hit = findMark(pos.x, pos.y);
            if (hit !== hoverRef.current) setHoverCode(hit);
            event.currentTarget.style.cursor = hit ? 'pointer' : 'grab';
          }
        }}
        onPointerUp={(event) => {
          if (!interactive) return;
          const pos = pointerPos(event);
          const wasMoved = dragRef.current.moved;
          dragRef.current.active = false;
          if (!wasMoved) {
            const hit = findMark(pos.x, pos.y);
            setActiveCode((current) => (hit ? (current === hit ? null : hit) : null));
          }
        }}
        onPointerLeave={() => {
          if (dragRef.current.active) return;
          setHoverCode(null);
        }}
        onWheel={(event) => {
          if (!interactive) return;
          if (!event.ctrlKey && !event.metaKey) return;
          event.preventDefault();
          setZoom(zoomRef.current + (event.deltaY > 0 ? -0.1 : 0.1));
        }}
        onKeyDown={(event) => {
          if (!interactive) return;
          if (event.key === 'ArrowLeft') {
            viewRef.current.yaw -= 0.18;
            event.preventDefault();
          } else if (event.key === 'ArrowRight') {
            viewRef.current.yaw += 0.18;
            event.preventDefault();
          } else if (event.key === 'ArrowUp') {
            viewRef.current.pitch -= 0.1;
            event.preventDefault();
          } else if (event.key === 'ArrowDown') {
            viewRef.current.pitch += 0.1;
            event.preventDefault();
          } else if (event.key === '+' || event.key === '=') {
            setZoom(zoomRef.current + 0.15);
          } else if (event.key === '-') {
            setZoom(zoomRef.current - 0.15);
          }
        }}
      />
      {interactive && (
        <div className="pointer-events-none absolute inset-x-0 bottom-2 flex items-center justify-between gap-2 px-3">
          <span className="pointer-events-auto inline-flex flex-wrap items-center gap-1.5 rounded-full border border-[#1d3f33] bg-[#04100c]/85 px-2.5 py-1 text-[10px] font-semibold text-[#9fd8c8] backdrop-blur">
            {spots.length > 0 ? (
              <>
                <span className="h-1.5 w-1.5 rounded-full bg-[#4fe3b4]" />
                {spots.length} configured {spots.length === 1 ? 'location' : 'locations'}
              </>
            ) : (
              <>No locations configured yet</>
            )}
          </span>
          <span className="pointer-events-auto flex items-center gap-1 rounded-full border border-[#1d3f33] bg-[#04100c]/85 px-1 py-1 backdrop-blur">
            <button type="button" aria-label="Zoom out" onClick={() => setZoom(zoomRef.current - 0.15)} className="flex h-6 w-6 items-center justify-center rounded-full text-sm font-bold text-[#9fd8c8] hover:bg-[#12352a] hover:text-white">
              −
            </button>
            <span className="min-w-[34px] text-center text-[10px] font-bold text-[#9fd8c8]">{zoomLabel}</span>
            <button type="button" aria-label="Zoom in" onClick={() => setZoom(zoomRef.current + 0.15)} className="flex h-6 w-6 items-center justify-center rounded-full text-sm font-bold text-[#9fd8c8] hover:bg-[#12352a] hover:text-white">
              +
            </button>
          </span>
        </div>
      )}
    </div>
  );
}
