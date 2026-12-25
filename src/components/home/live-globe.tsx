'use client';

import { useEffect, useId, useState } from 'react';

/**
 * Rotating, shaded globe that plots the production regions read from the live catalog.
 * Only cities with known coordinates are plotted; unknown names are skipped rather than guessed.
 * Pins are shown only for regions the database reports, so an empty catalog shows an empty globe.
 */

const R = 150; // sphere radius in SVG units
const C = 200; // centre of the 400 x 400 viewBox
const DEG = Math.PI / 180;
const BASE_LON = 20;
const SPIN_DEG_PER_SEC = 3;

const CITY_COORDS: Record<string, { lat: number; lon: number; code: string }> = {
  mumbai: { lat: 19.08, lon: 72.88, code: 'BOM' },
  singapore: { lat: 1.35, lon: 103.82, code: 'SIN' },
  frankfurt: { lat: 50.11, lon: 8.68, code: 'FRA' },
  london: { lat: 51.51, lon: -0.13, code: 'LHR' },
  'new york': { lat: 40.71, lon: -74.01, code: 'NYC' },
  dallas: { lat: 32.78, lon: -96.8, code: 'DFW' },
};

interface Point {
  x: number;
  y: number;
  visible: boolean;
}

function project(lat: number, lon: number, lon0: number): Point {
  const phi = lat * DEG;
  const lambda = (lon - lon0) * DEG;
  const phi0 = 15 * DEG; // tilt the globe slightly so the northern hemisphere reads best
  const x = Math.cos(phi) * Math.sin(lambda);
  const y = Math.cos(phi0) * Math.sin(phi) - Math.sin(phi0) * Math.cos(phi) * Math.cos(lambda);
  const z = Math.sin(phi0) * Math.sin(phi) + Math.cos(phi0) * Math.cos(phi) * Math.cos(lambda);
  return { x: C + R * x, y: C - R * y, visible: z >= 0 };
}

/** Builds an SVG path for a line of points, lifting the pen whenever the line goes behind the globe. */
function linePath(points: Point[]): string {
  let d = '';
  let pen = false;
  for (const p of points) {
    if (!p.visible) {
      pen = false;
      continue;
    }
    d += `${pen ? 'L' : 'M'}${p.x.toFixed(1)} ${p.y.toFixed(1)} `;
    pen = true;
  }
  return d;
}

export function LiveGlobe({ locations }: { locations: string[] }) {
  const [lon0, setLon0] = useState(BASE_LON);
  const uid = useId().replace(/:/g, '');

  useEffect(() => {
    if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) return;
    const start = performance.now();
    let frame = 0;
    const tick = (now: number) => {
      setLon0(BASE_LON + ((now - start) / 1000) * SPIN_DEG_PER_SEC);
      frame = requestAnimationFrame(tick);
    };
    frame = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(frame);
  }, []);

  // Graticule: meridians every 30 degrees and parallels every 30 degrees.
  const meridians: string[] = [];
  for (let lon = -180; lon < 180; lon += 30) {
    const pts: Point[] = [];
    for (let lat = -90; lat <= 90; lat += 3) pts.push(project(lat, lon, lon0));
    meridians.push(linePath(pts));
  }
  const parallels: string[] = [];
  for (let lat = -60; lat <= 60; lat += 30) {
    const pts: Point[] = [];
    for (let lon = -180; lon <= 180; lon += 3) pts.push(project(lat, lon, lon0));
    parallels.push(linePath(pts));
  }

  // Pins for the live regions that we have coordinates for.
  const seen = new Set<string>();
  const pins = locations
    .map((name) => {
      const key = name.split(',')[0].trim().toLowerCase();
      const entry = CITY_COORDS[key];
      if (!entry || seen.has(entry.code)) return null;
      seen.add(entry.code);
      return { ...entry, ...project(entry.lat, entry.lon, lon0) };
    })
    .filter((pin): pin is NonNullable<typeof pin> => pin !== null && pin.visible);

  const clipId = `globe-clip-${uid}`;
  const shadeId = `globe-shade-${uid}`;
  const glowId = `globe-glow-${uid}`;

  return (
    <svg
      viewBox="0 0 400 400"
      className="relative z-10 mx-auto h-full w-full"
      role="img"
      aria-label={`Globe showing ${locations.length} production ${locations.length === 1 ? 'region' : 'regions'}`}
    >
      <defs>
        <radialGradient id={shadeId} cx="36%" cy="30%" r="75%">
          <stop offset="0%" style={{ stopColor: 'rgb(var(--brand) / 0.55)' }} />
          <stop offset="45%" style={{ stopColor: 'rgb(var(--brand) / 0.18)' }} />
          <stop offset="80%" style={{ stopColor: 'rgb(var(--surface))' }} />
          <stop offset="100%" style={{ stopColor: 'rgb(var(--surface))' }} />
        </radialGradient>
        <radialGradient id={`${shadeId}-night`} cx="36%" cy="30%" r="90%">
          <stop offset="55%" stopColor="#000" stopOpacity="0" />
          <stop offset="100%" stopColor="#000" stopOpacity="0.55" />
        </radialGradient>
        <filter id={glowId} x="-30%" y="-30%" width="160%" height="160%">
          <feGaussianBlur stdDeviation="10" />
        </filter>
        <clipPath id={clipId}>
          <circle cx={C} cy={C} r={R} />
        </clipPath>
      </defs>

      {/* atmosphere glow */}
      <circle cx={C} cy={C} r={R + 14} style={{ fill: 'rgb(var(--brand) / 0.35)' }} filter={`url(#${glowId})`} />

      {/* ocean body */}
      <circle cx={C} cy={C} r={R} fill={`url(#${shadeId})`} />

      {/* graticule */}
      <g clipPath={`url(#${clipId})`} fill="none" strokeWidth={0.8} style={{ stroke: 'rgb(var(--brand) / 0.35)' }}>
        {meridians.map((d, i) => (
          <path key={`m${i}`} d={d} />
        ))}
        {parallels.map((d, i) => (
          <path key={`p${i}`} d={d} />
        ))}
      </g>

      {/* night-side shading and rim */}
      <circle cx={C} cy={C} r={R} fill={`url(#${shadeId}-night)`} />
      <circle cx={C} cy={C} r={R} fill="none" strokeWidth={1.2} style={{ stroke: 'rgb(var(--brand) / 0.6)' }} />

      {/* specular highlight */}
      <ellipse cx={C - 50} cy={C - 60} rx={42} ry={24} fill="#fff" opacity={0.08} transform={`rotate(-28 ${C - 50} ${C - 60})`} />

      {/* live region pins */}
      {pins.map((pin) => (
        <g key={pin.code}>
          <circle cx={pin.x} cy={pin.y} r={9} style={{ fill: 'rgb(var(--brand) / 0.2)' }} />
          <circle cx={pin.x} cy={pin.y} r={4} style={{ fill: 'rgb(var(--brand))' }} />
          <rect x={pin.x + 9} y={pin.y - 9} width={34} height={17} rx={5} style={{ fill: 'rgb(var(--surface))', stroke: 'rgb(var(--line))' }} />
          <text x={pin.x + 26} y={pin.y + 3} textAnchor="middle" fontSize={9} fontWeight={700} fontFamily="ui-monospace, monospace" style={{ fill: 'rgb(var(--ink))' }}>
            {pin.code}
          </text>
        </g>
      ))}
    </svg>
  );
}
