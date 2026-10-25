"use client";

import Link from "next/link";
import { Severity } from "@/lib/types";
import { useApi } from "@/lib/useApi";
import { scoreTone, timeAgo } from "@/lib/format";
import { SEVERITY_STYLE } from "@/lib/ui";
import { Card, EmptyBox, ErrorBox, Metric, PageHeader } from "@/components/ui";
import { TrendChart, TrendPoint } from "@/components/charts";

interface SecurityData {
  counts: Record<Severity, number>;
  averageSecurityScore: number | null;
  trend: TrendPoint[];
  topFiles: { file: string; count: number }[];
  findings: {
    id: string;
    severity: Severity;
    title: string;
    file: string;
    line: number | null;
    description: string;
    reviewId: string;
    repository: string;
    prNumber: number;
    createdAt: string;
  }[];
}

export default function SecurityPage() {
  const { data, error } = useApi<SecurityData>("/api/security");

  if (error) return <ErrorBox message={error} />;
  if (!data) return <p className="text-sm text-slate-500">Loading security findings...</p>;

  const { counts, averageSecurityScore, trend, topFiles, findings } = data;

  return (
    <div className="mx-auto max-w-6xl">
      <PageHeader
        title="Security"
        subtitle="Security-related findings from your reviews. This is an AI-assisted review, not a complete security scanner, so verify every finding."
      />

      <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <Metric
          label="Critical security issues"
          value={String(counts.critical)}
          tone={counts.critical > 0 ? "text-red-400" : "text-emerald-400"}
        />
        <Metric
          label="Security warnings"
          value={String(counts.warning)}
          tone={counts.warning > 0 ? "text-amber-400" : "text-emerald-400"}
        />
        <Metric
          label="Other security notes"
          value={String(counts.suggestion + counts.optimization)}
          tone="text-white"
        />
        <Metric
          label="Avg. security score"
          value={averageSecurityScore === null ? "-" : String(averageSecurityScore)}
          tone={scoreTone(averageSecurityScore)}
        />
      </div>

      <div className="mt-4 grid gap-4 lg:grid-cols-2">
        <Card title="Security score trend">
          <TrendChart points={trend} />
        </Card>
        <Card title="Files with most security findings">
          {topFiles.length === 0 ? (
            <p className="text-sm text-slate-500">Nothing flagged yet.</p>
          ) : (
            <ul className="space-y-2">
              {topFiles.map((f) => (
                <li key={f.file} className="flex justify-between gap-3 text-sm">
                  <span className="truncate font-mono text-xs text-slate-300">{f.file}</span>
                  <span className="shrink-0 text-xs text-slate-500">{f.count}</span>
                </li>
              ))}
            </ul>
          )}
        </Card>
      </div>

      <div className="mt-6">
        <h2 className="mb-3 text-sm font-semibold text-slate-200">
          Findings{" "}
          <span className="ml-1 rounded-full bg-white/10 px-2 py-0.5 text-xs text-slate-300">
            {findings.length}
          </span>
        </h2>

        {findings.length === 0 ? (
          <EmptyBox
            title="No security findings."
            hint="Nothing in your reviewed pull requests was flagged as a security issue."
          />
        ) : (
          <ul className="space-y-3">
            {findings.map((f) => {
              const sev = SEVERITY_STYLE[f.severity];
              return (
                <li key={f.id}>
                  <Link
                    href={`/reviews/${f.reviewId}`}
                    className={`block rounded-xl border border-l-4 border-white/10 bg-white/[0.03] p-4 transition hover:bg-white/[0.06] ${sev.border}`}
                  >
                    <div className="flex flex-wrap items-center gap-2 text-xs">
                      <span className={`rounded-md px-2 py-0.5 font-medium ${sev.badge}`}>
                        {sev.label}
                      </span>
                      <span className="font-mono text-slate-500">
                        {f.file}
                        {f.line !== null && `:${f.line}`}
                      </span>
                      <span className="ml-auto text-slate-500">
                        {f.repository} · #{f.prNumber} · {timeAgo(f.createdAt)}
                      </span>
                    </div>
                    <h3 className="mt-2 text-sm font-semibold text-slate-100">{f.title}</h3>
                    <p className="mt-1 line-clamp-2 text-xs leading-relaxed text-slate-400">
                      {f.description}
                    </p>
                  </Link>
                </li>
              );
            })}
          </ul>
        )}
      </div>
    </div>
  );
}