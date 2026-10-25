export interface TrendPoint {
  label: string;
  score: number;
  createdAt: string;
}

export function TrendChart({ points }: { points: TrendPoint[] }) {
  if (points.length < 2) {
    return <p className="text-sm text-slate-500">Needs at least 2 completed reviews.</p>;
  }

  const w = 300;
  const h = 110;
  const pad = 10;
  const coords = points.map((p, i) => ({
    ...p,
    x: pad + (i / (points.length - 1)) * (w - pad * 2),
    y: pad + (1 - p.score / 100) * (h - pad * 2),
  }));

  return (
    <div>
      <svg viewBox={`0 0 ${w} ${h}`} className="h-32 w-full">
        {[0.25, 0.5, 0.75].map((t) => (
          <line
            key={t}
            x1={pad}
            x2={w - pad}
            y1={pad + t * (h - pad * 2)}
            y2={pad + t * (h - pad * 2)}
            stroke="currentColor"
            className="text-white/10"
          />
        ))}
        <polyline
          points={coords.map((c) => `${c.x},${c.y}`).join(" ")}
          fill="none"
          stroke="#818cf8"
          strokeWidth="2"
          strokeLinejoin="round"
          strokeLinecap="round"
        />
        {coords.map((c) => (
          <circle key={`${c.label}-${c.createdAt}`} cx={c.x} cy={c.y} r="3.5" fill="#818cf8">
            <title>{`${c.label}: ${c.score}/100`}</title>
          </circle>
        ))}
      </svg>
      <div className="mt-1 flex justify-between text-[11px] text-slate-500">
        <span>{points[0].label}</span>
        <span>{points[points.length - 1].label}</span>
      </div>
    </div>
  );
}