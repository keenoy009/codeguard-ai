export default function Sparkline({ scores }: { scores: number[] }) {
  if (scores.length < 2) {
    return (
      <p className="flex h-10 items-center text-[11px] leading-tight text-slate-600">
        Trend appears after 2 reviews
      </p>
    );
  }

  const w = 100;
  const h = 32;
  const pad = 3;
  const points = scores
    .map((s, i) => {
      const x = pad + (i / (scores.length - 1)) * (w - pad * 2);
      const y = pad + (1 - s / 100) * (h - pad * 2);
      return `${x},${y}`;
    })
    .join(" ");

  return (
    <svg viewBox={`0 0 ${w} ${h}`} preserveAspectRatio="none" className="h-10 w-full">
      <polyline
        points={points}
        fill="none"
        stroke="#818cf8"
        strokeWidth="2"
        strokeLinecap="round"
        strokeLinejoin="round"
        vectorEffect="non-scaling-stroke"
      />
    </svg>
  );
}