export function PageHeader({ title, subtitle }: { title: string; subtitle: string }) {
  return (
    <div className="mb-6">
      <h1 className="text-2xl font-semibold tracking-tight text-white">{title}</h1>
      <p className="mt-1 text-sm text-slate-400">{subtitle}</p>
    </div>
  );
}

export function Card({
  title,
  subtitle,
  action,
  className = "",
  children,
}: {
  title: string;
  subtitle?: string;
  action?: React.ReactNode;
  className?: string;
  children: React.ReactNode;
}) {
  return (
    <section
      className={`relative overflow-hidden rounded-2xl border border-white/10 bg-gradient-to-b from-white/[0.06] to-white/[0.015] p-5 shadow-xl shadow-black/20 ${className}`}
    >
      <div className="mb-4 flex items-start justify-between gap-3">
        <div>
          <h2 className="text-sm font-semibold text-slate-100">{title}</h2>
          {subtitle && <p className="mt-0.5 text-xs text-slate-500">{subtitle}</p>}
        </div>
        {action}
      </div>
      {children}
    </section>
  );
}

export type StatIconName = "reviews" | "score" | "issues" | "critical" | "repos";

const STAT_ICONS: Record<StatIconName, React.ReactNode> = {
  reviews: (
    <>
      <polyline points="9 11 12 14 22 4" />
      <path d="M21 12v7a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h11" />
    </>
  ),
  score: <polyline points="22 12 18 12 15 21 9 3 6 12 2 12" />,
  issues: (
    <>
      <path d="M10.29 3.86L1.82 18a2 2 0 0 0 1.71 3h16.94a2 2 0 0 0 1.71-3L13.71 3.86a2 2 0 0 0-3.42 0z" />
      <line x1="12" y1="9" x2="12" y2="13" />
      <line x1="12" y1="17" x2="12.01" y2="17" />
    </>
  ),
  critical: (
    <>
      <circle cx="12" cy="12" r="10" />
      <line x1="12" y1="8" x2="12" y2="12" />
      <line x1="12" y1="16" x2="12.01" y2="16" />
    </>
  ),
  repos: <path d="M22 19a2 2 0 0 1-2 2H4a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h5l2 3h9a2 2 0 0 1 2 2z" />,
};

const ACCENTS = {
  indigo: { badge: "bg-indigo-500/15 text-indigo-300 ring-indigo-400/25", glow: "bg-indigo-500/15" },
  amber: { badge: "bg-amber-500/15 text-amber-300 ring-amber-400/25", glow: "bg-amber-500/15" },
  red: { badge: "bg-red-500/15 text-red-300 ring-red-400/25", glow: "bg-red-500/15" },
  emerald: { badge: "bg-emerald-500/15 text-emerald-300 ring-emerald-400/25", glow: "bg-emerald-500/15" },
} as const;

export function StatCard({
  label,
  value,
  tone,
  hint,
  icon,
  accent = "indigo",
}: {
  label: string;
  value: string;
  tone: string;
  hint?: string;
  icon: StatIconName;
  accent?: keyof typeof ACCENTS;
}) {
  const a = ACCENTS[accent];
  return (
    <div className="relative overflow-hidden rounded-2xl border border-white/10 bg-gradient-to-b from-white/[0.06] to-white/[0.015] p-5 shadow-xl shadow-black/20">
      <div className={`pointer-events-none absolute -right-8 -top-8 h-28 w-28 rounded-full blur-2xl ${a.glow}`} />
      <div className="relative flex items-start justify-between">
        <div>
          <p className="text-sm text-slate-400">{label}</p>
          <p className={`mt-2 text-3xl font-semibold tracking-tight ${tone}`}>{value}</p>
        </div>
        <span className={`flex h-10 w-10 items-center justify-center rounded-xl ring-1 ring-inset ${a.badge}`}>
          <svg
            width="18"
            height="18"
            viewBox="0 0 24 24"
            fill="none"
            stroke="currentColor"
            strokeWidth="2"
            strokeLinecap="round"
            strokeLinejoin="round"
          >
            {STAT_ICONS[icon]}
          </svg>
        </span>
      </div>
      {hint && <p className="relative mt-3 text-xs text-slate-500">{hint}</p>}
    </div>
  );
}

export function Metric({ label, value, tone }: { label: string; value: string; tone: string }) {
  return (
    <div className="rounded-2xl border border-white/10 bg-gradient-to-b from-white/[0.06] to-white/[0.015] p-5 shadow-xl shadow-black/20">
      <p className="text-sm text-slate-400">{label}</p>
      <p className={`mt-2 text-3xl font-semibold tracking-tight ${tone}`}>{value}</p>
    </div>
  );
}

export function RankedRow({
  rank,
  title,
  subtitle,
  right,
  rightClass = "text-slate-300",
  mono = false,
}: {
  rank: number;
  title: string;
  subtitle?: string;
  right: string;
  rightClass?: string;
  mono?: boolean;
}) {
  return (
    <li className="flex items-center gap-4 py-3">
      <span className="w-7 shrink-0 text-sm font-semibold text-indigo-300">
        {String(rank).padStart(2, "0")}
      </span>
      <div className="min-w-0 flex-1">
        <p className={`truncate text-sm text-slate-100 ${mono ? "font-mono text-xs" : ""}`}>{title}</p>
        {subtitle && <p className="truncate text-xs text-slate-500">{subtitle}</p>}
      </div>
      <p className={`shrink-0 text-sm font-semibold ${rightClass}`}>{right}</p>
    </li>
  );
}

export function ErrorBox({ message }: { message: string }) {
  return (
    <p className="rounded-lg border border-red-500/30 bg-red-500/10 px-4 py-3 text-sm text-red-300">
      {message}
    </p>
  );
}

export function EmptyBox({ title, hint }: { title: string; hint: string }) {
  return (
    <div className="rounded-2xl border border-dashed border-white/10 p-10 text-center">
      <p className="text-sm text-slate-300">{title}</p>
      <p className="mt-1 text-sm text-slate-500">{hint}</p>
    </div>
  );
}

export function BarRow({
  label,
  right,
  percent,
  barClass,
  color,
}: {
  label: string;
  right: string;
  percent: number;
  barClass?: string;
  color?: string;
}) {
  return (
    <li>
      <div className="mb-1 flex justify-between gap-3 text-xs">
        <span className="truncate text-slate-300">{label}</span>
        <span className="shrink-0 text-slate-500">{right}</span>
      </div>
      <div className="h-1.5 rounded-full bg-white/10">
        <div
          className={`h-1.5 rounded-full ${barClass ?? ""}`}
          style={{ width: `${Math.max(0, Math.min(100, percent))}%`, background: color }}
        />
      </div>
    </li>
  );
}