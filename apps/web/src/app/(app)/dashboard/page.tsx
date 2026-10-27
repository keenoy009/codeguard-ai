"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { apiFetch, ApiError } from "@/lib/api";
import { FindingCategory, ReviewListItem, ReviewStatus } from "@/lib/types";
import { scoreTone, timeAgo } from "@/lib/format";
import { CATEGORY_COLORS, CATEGORY_LABELS } from "@/lib/ui";
import { Profile, displayName, firstName } from "@/lib/user";
import { Card, EmptyBox, ErrorBox, RankedRow, StatCard } from "@/components/ui";
import { DonutChart, TrendChart, TrendPoint } from "@/components/charts";

interface DashboardData {
  totals: { reviews: number; averageScore: number | null; issues: number; critical: number };
  categories: Record<FindingCategory, number>;
  trend: TrendPoint[];
  repositories: { repository: string; averageScore: number; reviews: number }[];
  recent: ReviewListItem[];
}

const STATUS_STYLE: Record<ReviewStatus, string> = {
  queued: "bg-slate-500/15 text-slate-300",
  processing: "animate-pulse bg-indigo-500/20 text-indigo-200",
  completed: "bg-emerald-500/15 text-emerald-300",
  failed: "bg-red-500/15 text-red-300",
};

const COUNT_STYLE = {
  critical: "bg-red-500/15 text-red-300",
  warning: "bg-amber-500/15 text-amber-300",
  suggestion: "bg-sky-500/15 text-sky-300",
  optimization: "bg-emerald-500/15 text-emerald-300",
} as const;

function greeting(): string {
  const hour = new Date().getHours();
  if (hour < 12) return "Good morning";
  if (hour < 18) return "Good afternoon";
  return "Good evening";
}

export default function DashboardPage() {
  const [data, setData] = useState<DashboardData | null>(null);
  const [profile, setProfile] = useState<Profile | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    apiFetch<DashboardData>("/api/dashboard")
      .then(setData)
      .catch((err) =>
        setError(err instanceof ApiError ? err.message : "Could not load the dashboard")
      );
    apiFetch<Profile>("/api/me")
      .then(setProfile)
      .catch(() => {});
  }, []);

  if (error) return <ErrorBox message={error} />;
  if (!data) return <p className="text-sm text-slate-500">Loading dashboard...</p>;

  const { totals, categories, trend, repositories, recent } = data;
  const name = profile ? firstName(displayName(profile.name, profile.email)) : "";

  if (totals.reviews === 0 && recent.length === 0) {
    return (
      <div className="mx-auto max-w-5xl">
        <h1 className="text-2xl font-semibold tracking-tight text-white">
          {greeting()}
          {name ? `, ${name}` : ""}!
        </h1>
        <div className="mt-6">
          <EmptyBox
            title="No reviews yet."
            hint="Open or update a pull request in a repo you own, and CodeGuard will review it."
          />
        </div>
      </div>
    );
  }

  const perReview = totals.reviews > 0 ? (totals.issues / totals.reviews).toFixed(1) : null;

  return (
    <div className="mx-auto max-w-6xl">
      <div className="relative">
        <div className="pointer-events-none absolute -left-10 -top-10 h-40 w-72 rounded-full bg-indigo-600/20 blur-3xl" />
        <div className="relative flex flex-wrap items-end justify-between gap-4">
          <div>
            <h1 className="text-2xl font-semibold tracking-tight text-white">
              {greeting()}
              {name ? `, ${name}` : ""}!
            </h1>
            <p className="mt-1 text-sm text-slate-400">
              Here&apos;s what&apos;s happening with your pull request reviews.
            </p>
          </div>
          <Link
            href="/reviews"
            className="rounded-xl bg-gradient-to-r from-indigo-500 to-violet-600 px-4 py-2 text-sm font-semibold text-white shadow-lg shadow-indigo-900/40 transition hover:brightness-110"
          >
            View all reviews
          </Link>
        </div>
      </div>

      <div className="mt-6 grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <StatCard
          label="Total reviews"
          value={String(totals.reviews)}
          tone="text-white"
          icon="reviews"
          hint={`Across ${repositories.length} repositor${repositories.length === 1 ? "y" : "ies"}`}
        />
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
          subtitle="Your last 10 completed reviews"
          className="xl:col-span-2"
        >
          <TrendChart points={trend} />
        </Card>

        <Card title="Issues by category" subtitle="By number of findings">
          <DonutChart
            centerLabel="Issues"
            segments={(Object.keys(CATEGORY_LABELS) as FindingCategory[]).map((cat) => ({
              label: CATEGORY_LABELS[cat],
              value: categories[cat],
              color: CATEGORY_COLORS[cat],
            }))}
          />
        </Card>
      </div>

      <div className="mt-4 grid gap-4 xl:grid-cols-5">
        <Card
          title="Recent reviews"
          subtitle="Latest pull requests reviewed"
          className="xl:col-span-3"
          action={
            <Link
              href="/reviews"
              className="rounded-lg border border-white/10 px-3 py-1 text-xs text-slate-300 transition hover:bg-white/5"
            >
              View all
            </Link>
          }
        >
          <ul className="divide-y divide-white/10">
            {recent.map((r) => (
              <li key={r.id}>
                <Link
                  href={`/reviews/${r.id}`}
                  className="flex items-center gap-4 py-3 transition hover:opacity-90"
                >
                  <span
                    className={`flex h-11 w-11 shrink-0 items-center justify-center rounded-full border border-white/10 bg-white/5 text-sm font-semibold ${scoreTone(r.score)}`}
                  >
                    {r.score ?? "-"}
                  </span>
                  <div className="min-w-0 flex-1">
                    <p className="truncate text-sm text-slate-100">{r.prTitle}</p>
                    <p className="truncate text-xs text-slate-500">
                      {r.repository} · #{r.prNumber} · {timeAgo(r.createdAt)}
                    </p>
                  </div>
                  <div className="hidden flex-wrap justify-end gap-1.5 sm:flex">
                    {(Object.keys(COUNT_STYLE) as (keyof typeof COUNT_STYLE)[]).map(
                      (sev) =>
                        r.counts[sev] > 0 && (
                          <span key={sev} className={`rounded-md px-2 py-0.5 text-xs ${COUNT_STYLE[sev]}`}>
                            {r.counts[sev]} {sev}
                          </span>
                        )
                    )}
                  </div>
                  <span
                    className={`shrink-0 rounded-full px-2.5 py-1 text-xs font-medium capitalize ${STATUS_STYLE[r.status]}`}
                  >
                    {r.status}
                  </span>
                </Link>
              </li>
            ))}
          </ul>
        </Card>

        <Card
          title="Top repositories"
          subtitle="By number of reviews"
          className="xl:col-span-2"
        >
          {repositories.length === 0 ? (
            <p className="text-sm text-slate-500">No scored reviews yet.</p>
          ) : (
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
          )}
        </Card>
      </div>
    </div>
  );
}