"use client";

import Link from "next/link";
import { useParams } from "next/navigation";
import { FindingCategory, Severity } from "@/lib/types";
import { useApi } from "@/lib/useApi";
import { scoreTone } from "@/lib/format";
import {
  CATEGORY_COLORS,
  CATEGORY_LABELS,
  SEVERITY_ORDER,
  SEVERITY_STYLE,
  barTone,
} from "@/lib/ui";
import { BarRow, Card, EmptyBox, ErrorBox, RankedRow, StatCard } from "@/components/ui";
import { DonutChart, TrendChart, TrendPoint } from "@/components/charts";

interface RepoAnalytics {
  repository: { id: string; fullName: string; owner: string; name: string; pullRequests: number };
  totals: {
    reviews: number;
    averageScore: number | null;
    issues: number;
    critical: number;
    scoreChange: number | null;
  };
  categoryScores: {
    security: number | null;
    quality: number | null;
    performance: number | null;
    maintainability: number | null;
  };
  severities: Record<Severity, number>;
  categories: Record<FindingCategory, number>;
  trend: TrendPoint[];
  topFiles: { file: string; count: number }[];
  pulls: {
    number: number;
    title: string;
    reviews: number;
    latestScore: number | null;
    latestReviewId: string;
    issues: number;
    critical: number;
  }[];
}

const SEVERITY_COLORS: Record<Severity, string> = {
  critical: "#f87171",
  warning: "#fbbf24",
  suggestion: "#38bdf8",
  optimization: "#34d399",
};

function BackLink() {
  return (
    <Link href="/analytics" className="text-xs text-slate-500 transition hover:text-slate-300">
      &larr; All repositories
    </Link>
  );
}

export default function RepoAnalyticsPage() {
  const params = useParams<{ id: string }>();
  const { data, error } = useApi<RepoAnalytics>(`/api/repo-analytics/${params.id}`);

  if (error) {
    return (
      <div className="mx-auto max-w-5xl space-y-4">
        <BackLink />
        <ErrorBox message={error} />
      </div>
    );
  }
  if (!data) return <p className="text-sm text-slate-500">Loading analytics...</p>;

  const { repository, totals, categoryScores, severities, categories, trend, topFiles, pulls } =
    data;

  if (totals.reviews === 0) {
    return (
      <div className="mx-auto max-w-5xl space-y-4">
        <BackLink />
        <h1 className="text-2xl font-semibold tracking-tight text-white">{repository.name}</h1>
        <EmptyBox
          title="No completed reviews for this repository yet."
          hint="Analytics appear once CodeGuard has reviewed a pull request here."
        />
      </div>
    );
  }

  const perReview = (totals.issues / totals.reviews).toFixed(1);
  const change = totals.scoreChange;

  const categoryRows = [
    { label: "Security", value: categoryScores.security },
    { label: "Code quality", value: categoryScores.quality },
    { label: "Performance", value: categoryScores.performance },
    { label: "Maintainability", value: categoryScores.maintainability },
  ];

  const categoryKeys = (Object.keys(CATEGORY_LABELS) as FindingCategory[]).filter(
    (c) => categories[c] > 0
  );

  return (
    <div className="mx-auto max-w-6xl">
      <BackLink />

      <div className="mt-3 mb-6 flex flex-wrap items-end justify-between gap-4">
        <div className="min-w-0">
          <h1 className="text-2xl font-semibold tracking-tight text-white">{repository.name}</h1>
          <p className="mt-1 text-sm text-slate-400">
            {repository.fullName} · {repository.pullRequests} pull request
            {repository.pullRequests === 1 ? "" : "s"} · {totals.reviews} completed review
            {totals.reviews === 1 ? "" : "s"}
          </p>
        </div>
        <div className="flex gap-2">
          <a
            href={`https://github.com/${repository.fullName}`}
            target="_blank"
            rel="noopener noreferrer"
            className="rounded-xl border border-white/10 px-4 py-2 text-sm text-slate-200 transition hover:bg-white/5"
          >
            View on GitHub
          </a>
          <Link
            href={`/reviews?repo=${encodeURIComponent(repository.fullName)}`}
            className="rounded-xl bg-gradient-to-r from-indigo-500 to-violet-600 px-4 py-2 text-sm font-semibold text-white shadow-lg shadow-indigo-900/40 transition hover:brightness-110"
          >
            View reviews
          </Link>
        </div>
      </div>

      <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <StatCard
          label="Completed reviews"
          value={String(totals.reviews)}
          tone="text-white"
          icon="reviews"
        />
        <StatCard
          label="Average score"
          value={totals.averageScore === null ? "-" : String(totals.averageScore)}
          tone={scoreTone(totals.averageScore)}
          icon="score"
          accent="emerald"
          hint={
            change === null
              ? "Out of 100"
              : `${change > 0 ? "+" : ""}${change} since the first review`
          }
        />
        <StatCard
          label="Issues found"
          value={String(totals.issues)}
          tone="text-white"
          icon="issues"
          accent="amber"
          hint={`${perReview} per review`}
        />
        <StatCard
          label="Critical issues"
          value={String(totals.critical)}
          tone={totals.critical > 0 ? "text-red-400" : "text-emerald-400"}
          icon="critical"
          accent={totals.critical > 0 ? "red" : "emerald"}
          hint={totals.critical > 0 ? "Needs attention" : "All clear"}
        />
      </div>

      <div className="mt-4 grid gap-4 xl:grid-cols-3">
        <Card
          title="Review score trend"
          subtitle="Score of each completed review, oldest to newest"
          className="xl:col-span-2"
        >
          <TrendChart points={trend} />
        </Card>

        <Card title="Issues by severity" subtitle="Share of all findings">
          <DonutChart
            centerLabel="Issues"
            segments={SEVERITY_ORDER.map((sev) => ({
              label: SEVERITY_STYLE[sev].label,
              value: severities[sev],
              color: SEVERITY_COLORS[sev],
            }))}
          />
        </Card>
      </div>

      <div className="mt-4 grid gap-4 lg:grid-cols-3">
        <Card title="Average category scores" subtitle="Across all reviews of this repository">
          <ul className="space-y-4">
            {categoryRows.map((row) => (
              <BarRow
                key={row.label}
                label={row.label}
                right={row.value === null ? "-" : String(row.value)}
                percent={row.value ?? 0}
                barClass={barTone(row.value ?? 0)}
              />
            ))}
          </ul>
        </Card>

        <Card title="Issues by category" subtitle="Where problems show up">
          {totals.issues === 0 ? (
            <p className="text-sm text-slate-500">No issues found yet.</p>
          ) : (
            <ul className="space-y-4">
              {categoryKeys.map((cat) => (
                <BarRow
                  key={cat}
                  label={CATEGORY_LABELS[cat]}
                  right={`${categories[cat]} (${Math.round((categories[cat] / totals.issues) * 100)}%)`}
                  percent={(categories[cat] / totals.issues) * 100}
                  color={CATEGORY_COLORS[cat]}
                />
              ))}
            </ul>
          )}
        </Card>

        <Card title="Most flagged files" subtitle="Files with the most findings">
          {topFiles.length === 0 ? (
            <p className="text-sm text-slate-500">No flagged files yet.</p>
          ) : (
            <ul className="divide-y divide-white/10">
              {topFiles.map((f, i) => (
                <RankedRow key={f.file} rank={i + 1} title={f.file} mono right={String(f.count)} />
              ))}
            </ul>
          )}
        </Card>
      </div>

      <div className="mt-4">
        <Card title="Pull requests" subtitle="Latest result for each pull request in this repository">
          <ul className="divide-y divide-white/10">
            {pulls.map((p) => (
              <li key={p.number}>
                <Link
                  href={`/reviews/${p.latestReviewId}`}
                  className="flex items-center gap-4 py-3 transition hover:opacity-90"
                >
                  <span
                    className={`flex h-10 w-10 shrink-0 items-center justify-center rounded-full border border-white/10 bg-white/5 text-sm font-semibold ${scoreTone(p.latestScore)}`}
                  >
                    {p.latestScore ?? "-"}
                  </span>
                  <div className="min-w-0 flex-1">
                    <p className="truncate text-sm text-slate-100">
                      <span className="text-slate-500">#{p.number}</span> {p.title}
                    </p>
                    <p className="text-xs text-slate-500">
                      {p.reviews} review{p.reviews === 1 ? "" : "s"}
                    </p>
                  </div>
                  <div className="flex shrink-0 gap-1.5 text-xs">
                    {p.critical > 0 && (
                      <span className="rounded-md bg-red-500/15 px-2 py-0.5 text-red-300">
                        {p.critical} critical
                      </span>
                    )}
                    <span className="rounded-md bg-white/5 px-2 py-0.5 text-slate-300">
                      {p.issues} issue{p.issues === 1 ? "" : "s"}
                    </span>
                  </div>
                </Link>
              </li>
            ))}
          </ul>
        </Card>
      </div>
    </div>
  );
}