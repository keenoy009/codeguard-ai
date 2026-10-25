"use client";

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
import { BarRow, Card, EmptyBox, ErrorBox, Metric, PageHeader } from "@/components/ui";
import { TrendChart, TrendPoint } from "@/components/charts";

interface AnalyticsData {
  totals: { reviews: number; averageScore: number | null; issues: number; critical: number };
  severities: Record<Severity, number>;
  categories: Record<FindingCategory, number>;
  trend: TrendPoint[];
  repositories: { repository: string; averageScore: number; reviews: number }[];
  topFiles: { file: string; count: number }[];
}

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

  return (
    <div className="mx-auto max-w-6xl">
      <PageHeader title="Analytics" subtitle="Trends across your last 500 completed reviews." />

      <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <Metric label="Total reviews" value={String(totals.reviews)} tone="text-white" />
        <Metric
          label="Average score"
          value={totals.averageScore === null ? "-" : String(totals.averageScore)}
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

        <Card title="Issues by severity">
          {totals.issues === 0 ? (
            <p className="text-sm text-slate-500">No issues found yet.</p>
          ) : (
            <ul className="space-y-3">
              {SEVERITY_ORDER.map((sev) => (
                <BarRow
                  key={sev}
                  label={SEVERITY_STYLE[sev].label}
                  right={`${severities[sev]} (${Math.round((severities[sev] / totals.issues) * 100)}%)`}
                  percent={(severities[sev] / totals.issues) * 100}
                  barClass={SEVERITY_STYLE[sev].dot}
                />
              ))}
            </ul>
          )}
        </Card>

        <Card title="Issues by category">
          {totals.issues === 0 ? (
            <p className="text-sm text-slate-500">No issues found yet.</p>
          ) : (
            <ul className="space-y-3">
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
      </div>

      <div className="mt-4 grid gap-4 lg:grid-cols-2">
        <Card title="Repository health">
          <ul className="space-y-3">
            {repositories.map((r) => (
              <BarRow
                key={r.repository}
                label={r.repository}
                right={`${r.averageScore}% · ${r.reviews} review${r.reviews === 1 ? "" : "s"}`}
                percent={r.averageScore}
                barClass={barTone(r.averageScore)}
              />
            ))}
          </ul>
        </Card>

        <Card title="Most flagged files">
          {topFiles.length === 0 ? (
            <p className="text-sm text-slate-500">No flagged files yet.</p>
          ) : (
            <ul className="space-y-2">
              {topFiles.map((f) => (
                <li key={f.file} className="flex justify-between gap-3 text-sm">
                  <span className="truncate font-mono text-xs text-slate-300">{f.file}</span>
                  <span className="shrink-0 text-xs text-slate-500">
                    {f.count} finding{f.count === 1 ? "" : "s"}
                  </span>
                </li>
              ))}
            </ul>
          )}
        </Card>
      </div>
    </div>
  );
}