"use client";

import { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { apiFetch, ApiError } from "@/lib/api";
import { FindingCategory, ReviewListItem, ReviewStatus } from "@/lib/types";
import { scoreTone, timeAgo } from "@/lib/format";
import { CATEGORY_COLORS, CATEGORY_LABELS } from "@/lib/ui";
import { displayName, firstName } from "@/lib/user";
import { usePolling, useSession } from "@/lib/session";
import { toast } from "@/lib/toast";
import { Onboarding } from "@/components/Onboarding";
import { Icon } from "@/components/Icon";
import { Card, ErrorBox, RankedRow, StatCard } from "@/components/ui";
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

function DashboardSkeleton() {
  return (
    <div className="mx-auto max-w-6xl">
      <div className="skeleton h-8 w-64" />
      <div className="skeleton mt-3 h-4 w-80" />
      <div className="mt-6 grid gap-4 xl:grid-cols-4 sm:grid-cols-2">
        {[0, 1, 2, 3].map((i) => (
          <div key={i} className="skeleton h-28 rounded-2xl" />
        ))}
      </div>
      <div className="mt-4 grid gap-4 xl:grid-cols-3">
        <div className="skeleton h-72 rounded-2xl xl:col-span-2" />
        <div className="skeleton h-72 rounded-2xl" />
      </div>
    </div>
  );
}

export default function DashboardPage() {
  const { profile, github } = useSession();
  const [data, setData] = useState<DashboardData | null>(null);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(() => {
    apiFetch<DashboardData>("/api/dashboard")
      .then((d) => {
        setData(d);
        setError(null);
      })
      .catch((err) => setError(err instanceof ApiError ? err.message : "Could not load the dashboard"));
  }, []);

  useEffect(() => {
    load();
    const query = new URLSearchParams(window.location.search);
    if (query.get("welcome")) {
      toast.success("Welcome to CodeGuard AI", "Your account is ready. Reviews are being turned on for your repositories.");
    } else if (query.get("github") === "connected") {
      toast.success("Signed in with GitHub");
    }
    if (query.has("welcome") || query.has("github")) window.history.replaceState(null, "", "/dashboard");
  }, [load]);

  // New pull requests and finished reviews appear without a reload: poll fast while a
  // review is running, slowly otherwise
  const running = !!data?.recent.some((r) => r.status === "queued" || r.status === "processing");
  usePolling(load, running ? 4000 : 20000);

  if (error && !data) return <ErrorBox message={error} />;
  if (!data) return <DashboardSkeleton />;

  const { totals, categories, trend, repositories, recent } = data;
  const name = profile ? firstName(displayName(profile.name, profile.email)) : "";
  const connected = !!github?.connected && !github.needsReconnect;
  const setupDone = connected && (github?.activeRepos ?? 0) > 0 && recent.length > 0;

  if (totals.reviews === 0 && recent.length === 0) {
    return (
      <div className="mx-auto max-w-6xl">
        <h1 className="text-2xl font-semibold tracking-tight text-white">
          {greeting()}
          {name ? `, ${name}` : ""}
        </h1>
        <p className="mt-1 text-sm text-slate-400">Let&apos;s get your first pull request reviewed.</p>
        <div className="mt-6">
          <Onboarding hasReviews={false} />
        </div>
        <div className="mt-4 grid gap-4 md:grid-cols-3">
          {[
            { icon: "security" as const, t: "Security findings", d: "Injection, auth gaps, secrets and unsafe input, ranked by severity." },
            { icon: "code" as const, t: "Fixes on the diff", d: "Each finding is pinned to its line with a suggested patch." },
            { icon: "analytics" as const, t: "Quality over time", d: "Scores and trends per repository as your team ships." },
          ].map((f) => (
            <div key={f.t} className="rounded-2xl border border-white/10 bg-white/[0.02] p-5">
              <Icon name={f.icon} size={18} className="text-indigo-300" />
              <p className="mt-3 text-sm font-medium text-slate-100">{f.t}</p>
              <p className="mt-1 text-xs leading-relaxed text-slate-500">{f.d}</p>
            </div>
          ))}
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
              {name ? `, ${name}` : ""}
            </h1>
            <p className="mt-1 flex items-center gap-2 text-sm text-slate-400">
              {running ? (
                <>
                  <span className="h-2 w-2 animate-pulse rounded-full bg-indigo-400" />
                  A review is running. This page updates on its own.
                </>
              ) : (
                <>Here&apos;s what&apos;s happening with your pull request reviews.</>
              )}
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

      {!setupDone && (
        <div className="mt-6">
          <Onboarding hasReviews={recent.length > 0} />
        </div>
      )}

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