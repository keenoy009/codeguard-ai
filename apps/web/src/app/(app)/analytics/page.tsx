"use client";

import { FindingCategory, Severity } from "@/lib/types";
import { useApi } from "@/lib/useApi";
import { scoreTone } from "@/lib/format";
import { CATEGORY_COLORS, CATEGORY_LABELS, SEVERITY_ORDER, SEVERITY_STYLE } from "@/lib/ui";
import {
  BarRow,
  Card,
  EmptyBox,
  ErrorBox,
  PageHeader,
  RankedRow,
  StatCard,
} from "@/components/ui";
import { DonutChart, TrendChart, TrendPoint } from "@/components/charts";

interface AnalyticsData {
  totals: { reviews: number; averageScore: number | null; issues: number; critical: number };
  severities: Record<Severity, number>;
  categories: Record<FindingCategory, number>;
  trend: TrendPoint[];
  repositories: { repository: string; averageScore: number; reviews: number }[];
  topFiles: { file: string; count: number }[];
}

const SEVERITY_COLORS: Record<Severity, string> = {
  critical: "#f87171",
  warning: "#fbbf24",
  suggestion: "#38bdf8",
  optimization: "#34d399",
};

export default function AnalyticsPage() {
  const { data, error } = useApi<AnalyticsData>("/api/analytics");

  if (error) return <ErrorBox message={error} />;
  if (!data) return <p className="text-sm text-slate-500">Loading analytics...</p>;

  const { totals, severities, categories, trend, repositories, topFiles } = data;

  if (totals.reviews === 0) {
    return (
      <div className="mx-auto max-w-5xl">
        <PageHeader title="Analytics" subtitle="Trends across your reviews." />
        <EmptyBox
          title="No completed reviews yet."
          hint="Analytics appear once CodeGuard has reviewed a pull request."
        />
      </div>
    );
  }

  const categoryKeys = (Object.keys(CATEGORY_LABELS) as FindingCategory[]).filter(
    (c) => categories[c] > 0
  );
  const perReview = totals.reviews > 0 ? (totals.issues / totals.reviews).toFixed(1) : null;

  return (
    <div className="mx-auto max-w-6xl">
      <PageHeader title="Analytics" subtitle="Trends across your last 500 completed reviews." />

      <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <StatCard label="Total reviews" value={String(totals.reviews)} tone="text-white" icon="reviews" />
        <StatCard
          label="Average score"
          value={totals.averageScore === null ? "-" : String(totals.averageScore)}
          tone={scoreTone(totals.averageScore)}
          icon="score"
          accent="emerald"
          hint="Out of 100"
        />
        <StatCard
          label="Issues found"
          value={String(totals.issues)}
          tone="text-white"
          icon="issues"
          accent="amber"
          hint={perReview ? `${perReview} per review` : undefined}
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

        <Card title="Repository health" subtitle="Average score per repository">
          <ul className="divide-y divide-white/10">
            {repositories.map((r, i) => (
              <RankedRow
                key={r.repository}
                rank={i + 1}
                title={r.repository}
                subtitle={`${r.reviews} review${r.reviews === 1 ? "" : "s"}`}
                right={`${r.averageScore}%`}
                rightClass={scoreTone(r.averageScore)}
              />
            ))}
          </ul>
        </Card>

        <Card title="Most flagged files" subtitle="Files with the most findings">
          {topFiles.length === 0 ? (
            <p className="text-sm text-slate-500">No flagged files yet.</p>
          ) : (
            <ul className="divide-y divide-white/10">
              {topFiles.map((f, i) => (
                <RankedRow
                  key={f.file}
                  rank={i + 1}
                  title={f.file}
                  mono
                  right={`${f.count}`}
                />
              ))}
            </ul>
          )}
        </Card>
      </div>
    </div>
  );
}