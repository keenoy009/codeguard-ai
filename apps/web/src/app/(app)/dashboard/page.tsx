"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { apiFetch, ApiError } from "@/lib/api";
import { FindingCategory, ReviewListItem } from "@/lib/types";
import { scoreTone, timeAgo } from "@/lib/format";
import { CATEGORY_COLORS, CATEGORY_LABELS, barTone } from "@/lib/ui";

interface DashboardData {
  totals: { reviews: number; averageScore: number | null; issues: number; critical: number };
  categories: Record<FindingCategory, number>;
  trend: { label: string; score: number; createdAt: string }[];
  repositories: { repository: string; averageScore: number; reviews: number }[];
  recent: ReviewListItem[];
}

const COUNT_STYLE = {
  critical: "bg-red-500/15 text-red-300",
  warning: "bg-amber-500/15 text-amber-300",
  suggestion: "bg-sky-500/15 text-sky-300",
  optimization: "bg-emerald-500/15 text-emerald-300",
} as const;

function Card({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <section className="rounded-xl border border-white/10 bg-white/[0.03] p-5">
      <h2 className="mb-4 text-sm font-semibold text-slate-200">{title}</h2>
      {children}
    </section>
  );
}

function Metric({ label, value, tone }: { label: string; value: string; tone: string }) {
  return (
    <div className="rounded-xl border border-white/10 bg-white/[0.03] p-5">
      <p className="text-xs text-slate-500">{label}</p>
      <p className={`mt-2 text-3xl font-semibold ${tone}`}>{value}</p>
    </div>
  );
}

function TrendChart({ points }: { points: DashboardData["trend"] }) {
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
  const line = coords.map((c) => `${c.x},${c.y}`).join(" ");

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
          points={line}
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

export default function DashboardPage() {
  const [data, setData] = useState<DashboardData | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    apiFetch<DashboardData>("/api/dashboard")
      .then(setData)
      .catch((err) =>
        setError(err instanceof ApiError ? err.message : "Could not load the dashboard")
      );
  }, []);

  if (error) {
    return (
      <p className="rounded-lg border border-red-500/30 bg-red-500/10 px-4 py-3 text-sm text-red-300">
        {error}
      </p>
    );
  }

  if (!data) return <p className="text-sm text-slate-500">Loading dashboard...</p>;

  const { totals, categories, trend, repositories, recent } = data;
  const categoryTotal = Object.values(categories).reduce((sum, n) => sum + n, 0);
  const categoryRows = (Object.keys(CATEGORY_LABELS) as FindingCategory[]).filter(
    (c) => categories[c] > 0
  );

  if (totals.reviews === 0 && recent.length === 0) {
    return (
      <div className="mx-auto max-w-5xl">
        <h1 className="text-xl font-semibold text-white">Dashboard</h1>
        <div className="mt-6 rounded-xl border border-dashed border-white/10 p-10 text-center">
          <p className="text-sm text-slate-300">No reviews yet.</p>
          <p className="mt-1 text-sm text-slate-500">
            Open or update a pull request in a repo you own, and CodeGuard will review it.
          </p>
        </div>
      </div>
    );
  }

  return (
    <div className="mx-auto max-w-6xl">
      <h1 className="text-xl font-semibold text-white">Dashboard</h1>
      <p className="mt-1 text-sm text-slate-400">How your pull requests are doing.</p>

      <div className="mt-6 grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <Metric label="Total reviews" value={String(totals.reviews)} tone="text-white" />
        <Metric
          label="Average score"
          value={totals.averageScore === null ? "-" : `${totals.averageScore}`}
          tone={scoreTone(totals.averageScore)}
        />
        <Metric label="Issues found" value={String(totals.issues)} tone="text-white" />
        <Metric
          label="Critical issues"
          value={String(totals.critical)}
          tone={totals.critical > 0 ? "text-red-400" : "text-emerald-400"}
        />
      </div>

      <div className="mt-4 grid gap-4 lg:grid-cols-3">
        <Card title="Review score trend">
          <TrendChart points={trend} />
        </Card>

        <Card title="Issues by category">
          {categoryTotal === 0 ? (
            <p className="text-sm text-slate-500">No issues found yet.</p>
          ) : (
            <ul className="space-y-3">
              {categoryRows.map((cat) => {
                const percent = Math.round((categories[cat] / categoryTotal) * 100);
                return (
                  <li key={cat}>
                    <div className="mb-1 flex justify-between text-xs">
                      <span className="text-slate-300">{CATEGORY_LABELS[cat]}</span>
                      <span className="text-slate-500">
                        {categories[cat]} ({percent}%)
                      </span>
                    </div>
                    <div className="h-1.5 rounded-full bg-white/10">
                      <div
                        className="h-1.5 rounded-full"
                        style={{ width: `${percent}%`, background: CATEGORY_COLORS[cat] }}
                      />
                    </div>
                  </li>
                );
              })}
            </ul>
          )}
        </Card>

        <Card title="Repository health">
          {repositories.length === 0 ? (
            <p className="text-sm text-slate-500">No scored reviews yet.</p>
          ) : (
            <ul className="space-y-3">
              {repositories.map((r) => (
                <li key={r.repository}>
                  <div className="mb-1 flex justify-between text-xs">
                    <span className="truncate text-slate-300">{r.repository}</span>
                    <span className={scoreTone(r.averageScore)}>{r.averageScore}%</span>
                  </div>
                  <div className="h-1.5 rounded-full bg-white/10">
                    <div
                      className={`h-1.5 rounded-full ${barTone(r.averageScore)}`}
                      style={{ width: `${r.averageScore}%` }}
                    />
                  </div>
                  <p className="mt-1 text-[11px] text-slate-500">
                    {r.reviews} review{r.reviews === 1 ? "" : "s"}
                  </p>
                </li>
              ))}
            </ul>
          )}
        </Card>
      </div>

      <div className="mt-4">
        <Card title="Recent reviews">
          <ul className="divide-y divide-white/10">
            {recent.map((r) => (
              <li key={r.id}>
                <Link
                  href={`/reviews/${r.id}`}
                  className="flex items-center gap-4 py-3 transition hover:bg-white/[0.03]"
                >
                  <span className={`w-10 text-center text-xl font-semibold ${scoreTone(r.score)}`}>
                    {r.score ?? "-"}
                  </span>
                  <div className="min-w-0 flex-1">
                    <p className="truncate text-sm text-slate-100">{r.prTitle}</p>
                    <p className="truncate text-xs text-slate-500">
                      {r.repository} · #{r.prNumber} · {timeAgo(r.createdAt)}
                    </p>
                  </div>
                  <div className="hidden flex-wrap gap-1.5 sm:flex">
                    {(Object.keys(COUNT_STYLE) as (keyof typeof COUNT_STYLE)[]).map(
                      (sev) =>
                        r.counts[sev] > 0 && (
                          <span
                            key={sev}
                            className={`rounded-md px-2 py-0.5 text-xs ${COUNT_STYLE[sev]}`}
                          >
                            {r.counts[sev]} {sev}
                          </span>
                        )
                    )}
                  </div>
                  <span className="shrink-0 text-xs capitalize text-slate-400">{r.status}</span>
                </Link>
              </li>
            ))}
          </ul>
        </Card>
      </div>
    </div>
  );
}