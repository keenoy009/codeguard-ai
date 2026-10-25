export function PageHeader({ title, subtitle }: { title: string; subtitle: string }) {
  return (
    <div className="mb-6">
      <h1 className="text-xl font-semibold text-white">{title}</h1>
      <p className="mt-1 text-sm text-slate-400">{subtitle}</p>
    </div>
  );
}

export function Card({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <section className="rounded-xl border border-white/10 bg-white/[0.03] p-5">
      <h2 className="mb-4 text-sm font-semibold text-slate-200">{title}</h2>
      {children}
    </section>
  );
}

export function Metric({ label, value, tone }: { label: string; value: string; tone: string }) {
  return (
    <div className="rounded-xl border border-white/10 bg-white/[0.03] p-5">
      <p className="text-xs text-slate-500">{label}</p>
      <p className={`mt-2 text-3xl font-semibold ${tone}`}>{value}</p>
    </div>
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
    <div className="rounded-xl border border-dashed border-white/10 p-10 text-center">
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