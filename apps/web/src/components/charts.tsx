"use client";

import { useId } from "react";

export interface TrendPoint {
  label: string;
  score: number;
  createdAt: string;
}

function smoothPath(coords: { x: number; y: number }[]): string {
  let d = `M ${coords[0].x} ${coords[0].y}`;
  for (let i = 1; i < coords.length; i += 1) {
    const prev = coords[i - 1];
    const cur = coords[i];
    const mid = (prev.x + cur.x) / 2;
    d += ` C ${mid} ${prev.y}, ${mid} ${cur.y}, ${cur.x} ${cur.y}`;
  }
  return d;
}

export function TrendChart({ points }: { points: TrendPoint[] }) {
  const gid = useId().replace(/:/g, "");

  if (points.length < 2) {
    return <p className="text-sm text-slate-500">Needs at least 2 completed reviews.</p>;
  }

  const w = 600;
  const h = 230;
  const left = 32;
  const right = 12;
  const top = 12;
  const bottom = 28;
  const innerW = w - left - right;
  const innerH = h - top - bottom;
  const baseY = top + innerH;

  const coords = points.map((p, i) => ({
    ...p,
    x: left + (i / (points.length - 1)) * innerW,
    y: top + (1 - p.score / 100) * innerH,
  }));

  const line = smoothPath(coords);
  const area = `${line} L ${coords[coords.length - 1].x} ${baseY} L ${coords[0].x} ${baseY} Z`;

  const labelIndexes = Array.from(new Set([0, Math.floor((points.length - 1) / 2), points.length - 1]));

  return (
    <svg viewBox={`0 0 ${w} ${h}`} className="w-full">
      <defs>
        <linearGradient id={`${gid}-fill`} x1="0" y1="0" x2="0" y2="1">
          <stop offset="0%" stopColor="#818cf8" stopOpacity="0.45" />
          <stop offset="100%" stopColor="#818cf8" stopOpacity="0" />
        </linearGradient>
        <linearGradient id={`${gid}-line`} x1="0" y1="0" x2="1" y2="0">
          <stop offset="0%" stopColor="#6366f1" />
          <stop offset="100%" stopColor="#a78bfa" />
        </linearGradient>
      </defs>

      {[0, 25, 50, 75, 100].map((tick) => {
        const y = top + (1 - tick / 100) * innerH;
        return (
          <g key={tick}>
            <line x1={left} x2={w - right} y1={y} y2={y} stroke="currentColor" className="text-white/10" strokeDasharray="3 4" />
            <text x={left - 8} y={y + 3} textAnchor="end" fontSize="10" className="fill-slate-500">
              {tick}
            </text>
          </g>
        );
      })}

      <path d={area} fill={`url(#${gid}-fill)`} />
      <path d={line} fill="none" stroke={`url(#${gid}-line)`} strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round" />

      {coords.map((c) => (
        <circle key={`${c.label}-${c.createdAt}`} cx={c.x} cy={c.y} r="4" fill="#a5b4fc" stroke="#0a0f1c" strokeWidth="2">
          <title>{`${c.label}: ${c.score}/100`}</title>
        </circle>
      ))}

      {labelIndexes.map((i) => (
        <text
          key={i}
          x={coords[i].x}
          y={h - 8}
          textAnchor={i === 0 ? "start" : i === points.length - 1 ? "end" : "middle"}
          fontSize="10"
          className="fill-slate-500"
        >
          {coords[i].label}
        </text>
      ))}
    </svg>
  );
}

export interface DonutSegment {
  label: string;
  value: number;
  color: string;
}

export function DonutChart({
  segments,
  centerLabel = "Total",
}: {
  segments: DonutSegment[];
  centerLabel?: string;
}) {
  const items = segments.filter((s) => s.value > 0);
  const total = items.reduce((sum, s) => sum + s.value, 0);

  if (total === 0) {
    return <p className="text-sm text-slate-500">Nothing to show yet.</p>;
  }

  const r = 38;
  const c = 2 * Math.PI * r;
  const gap = items.length > 1 ? 1.5 : 0;
  const starts = items.map((_, i) => items.slice(0, i).reduce((sum, s) => sum + s.value, 0));

  return (
    <div className="flex flex-wrap items-center gap-6">
      <div className="relative h-36 w-36 shrink-0">
        <svg viewBox="0 0 100 100" className="h-full w-full -rotate-90">
          <circle cx="50" cy="50" r={r} fill="none" stroke="currentColor" strokeWidth="12" className="text-white/5" />
          {items.map((s, i) => {
            const len = Math.max(0, (s.value / total) * c - gap);
            return (
              <circle
                key={s.label}
                cx="50"
                cy="50"
                r={r}
                fill="none"
                stroke={s.color}
                strokeWidth="12"
                strokeDasharray={`${len} ${c - len}`}
                strokeDashoffset={-(starts[i] / total) * c}
              />
            );
          })}
        </svg>
        <div className="absolute inset-0 flex flex-col items-center justify-center">
          <span className="text-2xl font-semibold text-white">{total}</span>
          <span className="text-[11px] text-slate-500">{centerLabel}</span>
        </div>
      </div>

      <ul className="min-w-0 flex-1 space-y-2.5 text-sm">
        {items.map((s) => (
          <li key={s.label} className="flex items-center gap-2.5 whitespace-nowrap">
            <span className="h-2.5 w-2.5 shrink-0 rounded-full" style={{ background: s.color }} />
            <span className="text-slate-300">{s.label}</span>
            <span className="ml-auto pl-3 text-xs text-slate-500">
              {Math.round((s.value / total) * 100)}% ({s.value})
            </span>
          </li>
        ))}
      </ul>
    </div>
  );
}