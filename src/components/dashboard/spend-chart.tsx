'use client';

import { useId, useState } from 'react';

export interface SpendPoint {
  label: string;
  value: number;
  count: number;
}

/**
 * Real data only: renders a smooth area chart from verified payment totals per month.
 * When there is no data, a clear empty state is shown instead of invented numbers.
 */
export function SpendChart({ data, currencySymbol }: { data: SpendPoint[]; currencySymbol: string }) {
  const uid = useId().replace(/:/g, '');
  const [hover, setHover] = useState<number | null>(null);
  const total = data.reduce((sum, point) => sum + point.value, 0);
  const max = Math.max(...data.map((point) => point.value), 0);
  const W = 640;
  const H = 220;
  const padL = 12;
  const padR = 12;
  const padT = 18;
  const padB = 30;
  const innerW = W - padL - padR;
  const innerH = H - padT - padB;

  if (total <= 0 || max <= 0) {
    return (
      <div className="flex h-[220px] flex-col items-center justify-center rounded-2xl border border-dashed border-line bg-elevated/20 text-center">
        <p className="text-sm font-bold text-ink">No verified spending yet</p>
        <p className="mt-1 max-w-sm text-xs leading-relaxed text-muted">
          This chart only draws verified payments from your account. Once your first payment is confirmed, real monthly totals appear here.
        </p>
      </div>
    );
  }

  const stepX = data.length > 1 ? innerW / (data.length - 1) : 0;
  const points = data.map((point, index) => ({
    x: padL + index * stepX,
    y: padT + innerH - (point.value / max) * innerH,
    ...point,
  }));

  // Smooth cubic path through the real points.
  const line = points
    .map((point, index) => {
      if (index === 0) return `M ${point.x} ${point.y}`;
      const prev = points[index - 1];
      const cx = (prev.x + point.x) / 2;
      return `C ${cx} ${prev.y}, ${cx} ${point.y}, ${point.x} ${point.y}`;
    })
    .join(' ');
  const area = `${line} L ${points[points.length - 1].x} ${padT + innerH} L ${points[0].x} ${padT + innerH} Z`;
  const active = hover !== null ? points[hover] : points[points.length - 1];
  const fmt = (value: number) =>
    `${currencySymbol}${value.toLocaleString(undefined, { minimumFractionDigits: value < 100 ? 2 : 0, maximumFractionDigits: value < 100 ? 2 : 0 })}`;

  return (
    <div className="relative">
      <svg viewBox={`0 0 ${W} ${H}`} className="h-[220px] w-full overflow-visible" role="img" aria-label={`Verified spending over the last six months, total ${fmt(total)}`}>
        <defs>
          <linearGradient id={`area-${uid}`} x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stopColor="rgb(var(--brand))" stopOpacity="0.42" />
            <stop offset="100%" stopColor="rgb(var(--brand))" stopOpacity="0.02" />
          </linearGradient>
          <linearGradient id={`line-${uid}`} x1="0" y1="0" x2="1" y2="0">
            <stop offset="0%" stopColor="rgb(var(--brand))" />
            <stop offset="100%" stopColor="rgb(var(--brand-strong))" />
          </linearGradient>
        </defs>
        {[0.25, 0.5, 0.75, 1].map((ratio) => (
          <line
            key={ratio}
            x1={padL}
            x2={W - padR}
            y1={padT + innerH - innerH * ratio}
            y2={padT + innerH - innerH * ratio}
            stroke="rgb(var(--line) / 0.7)"
            strokeDasharray="3 5"
          />
        ))}
        <line x1={padL} x2={W - padR} y1={padT + innerH} y2={padT + innerH} stroke="rgb(var(--line))" />
        <path d={area} fill={`url(#area-${uid})`} />
        <path d={line} fill="none" stroke={`url(#line-${uid})`} strokeWidth="2.4" strokeLinecap="round" />
        {points.map((point, index) => {
          const selected = hover === index;
          return (
            <g key={point.label}>
              <rect
                x={point.x - stepX / 2}
                y={padT}
                width={stepX || innerW}
                height={innerH}
                fill="transparent"
                onMouseEnter={() => setHover(index)}
                onMouseLeave={() => setHover(null)}
                onTouchStart={() => setHover(index)}
              />
              {(selected || index === points.length - 1) && (
                <>
                  <circle cx={point.x} cy={point.y} r="7" fill="rgb(var(--brand))" opacity="0.18" />
                  <circle cx={point.x} cy={point.y} r="3.4" fill="rgb(var(--brand-strong))" stroke="rgb(var(--card))" strokeWidth="1.5" />
                </>
              )}
              <text x={point.x} y={H - 8} textAnchor="middle" fontSize="10" fill="rgb(var(--muted))" fontWeight="600">
                {point.label}
              </text>
            </g>
          );
        })}
        {active && (
          <g transform={`translate(${Math.min(W - 128, Math.max(0, active.x - 56))}, ${Math.max(0, active.y - 46)})`}>
            <rect width="116" height="38" rx="10" fill="rgb(var(--card))" stroke="rgb(var(--brand) / 0.4)" />
            <text x="10" y="15" fontSize="9" fill="rgb(var(--muted))" fontWeight="700">
              {active.label.toUpperCase()}
            </text>
            <text x="10" y="30" fontSize="12" fill="rgb(var(--ink))" fontWeight="800">
              {fmt(active.value)}
            </text>
          </g>
        )}
      </svg>
      <div className="mt-1 flex flex-wrap items-center justify-between gap-2 text-[11px] text-muted">
        <span>{data.reduce((sum, point) => sum + point.count, 0)} verified payments in this period</span>
        <span className="font-semibold text-ink">Total {fmt(total)}</span>
      </div>
    </div>
  );
}
