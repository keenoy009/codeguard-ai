"use client";

import { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { apiFetch, ApiError } from "@/lib/api";
import { ReviewListItem, ReviewStatus } from "@/lib/types";
import { scoreTone, timeAgo } from "@/lib/format";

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

export default function ReviewsPage() {
  const [reviews, setReviews] = useState<ReviewListItem[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [query, setQuery] = useState("");

  useEffect(() => {
    const q = new URLSearchParams(window.location.search).get("q");
    if (q) setQuery(q);
  }, []);

  const load = useCallback(async () => {
    try {
      const data = await apiFetch<{ reviews: ReviewListItem[] }>("/api/reviews");
      setReviews(data.reviews);
      setError(null);
    } catch (err) {
      setError(err instanceof ApiError ? err.message : "Could not load reviews");
    }
  }, []);

  useEffect(() => {
    load();
  }, [load]);

  const hasPending =
    reviews?.some((r) => r.status === "queued" || r.status === "processing") ?? false;

  useEffect(() => {
    if (!hasPending) return;
    const id = setInterval(load, 5000);
    return () => clearInterval(id);
  }, [hasPending, load]);

  const needle = query.trim().toLowerCase();
  const shown =
    reviews && needle
      ? reviews.filter((r) =>
          `${r.prTitle} ${r.repository} #${r.prNumber}`.toLowerCase().includes(needle)
        )
      : reviews;

  function clearSearch() {
    setQuery("");
    window.history.replaceState(null, "", "/reviews");
  }

  return (
    <div className="mx-auto max-w-5xl">
      <div className="mb-6">
        <h1 className="text-xl font-semibold text-white">Reviews</h1>
        <p className="mt-1 text-sm text-slate-400">
          Every AI review of your pull requests, newest first.
        </p>
      </div>

      {needle && reviews && (
        <div className="mb-4 flex items-center justify-between rounded-lg border border-indigo-400/30 bg-indigo-500/10 px-4 py-2.5 text-sm text-indigo-200">
          <span>
            {shown?.length ?? 0} result{shown?.length === 1 ? "" : "s"} for &ldquo;{query.trim()}
            &rdquo;
          </span>
          <button onClick={clearSearch} className="text-xs text-indigo-300 hover:text-white">
            Clear
          </button>
        </div>
      )}

      {error && (
        <p className="mb-4 rounded-lg border border-red-500/30 bg-red-500/10 px-4 py-3 text-sm text-red-300">
          {error}
        </p>
      )}

      {!reviews && !error && <p className="text-sm text-slate-500">Loading reviews...</p>}

      {reviews && reviews.length === 0 && (
        <div className="rounded-xl border border-dashed border-white/10 p-10 text-center">
          <p className="text-sm text-slate-300">No reviews yet.</p>
          <p className="mt-1 text-sm text-slate-500">
            Open or update a pull request in a repo you own, and CodeGuard will review it.
          </p>
        </div>
      )}

      {reviews && reviews.length > 0 && shown && shown.length === 0 && (
        <div className="rounded-xl border border-dashed border-white/10 p-10 text-center">
          <p className="text-sm text-slate-300">No reviews match your search.</p>
        </div>
      )}

      {shown && shown.length > 0 && (
        <ul className="space-y-3">
          {shown.map((r) => {
            const total =
              r.counts.critical + r.counts.warning + r.counts.suggestion + r.counts.optimization;

            return (
              <li key={r.id}>
                <Link
                  href={`/reviews/${r.id}`}
                  className="flex items-center gap-5 rounded-xl border border-white/10 bg-white/[0.03] px-5 py-4 transition hover:border-indigo-400/40 hover:bg-white/[0.05]"
                >
                  <div className="w-14 shrink-0 text-center">
                    <div className={`text-2xl font-semibold ${scoreTone(r.score)}`}>
                      {r.score ?? "-"}
                    </div>
                    <div className="text-[10px] uppercase tracking-wide text-slate-500">score</div>
                  </div>

                  <div className="min-w-0 flex-1">
                    <p className="truncate text-sm font-medium text-slate-100">{r.prTitle}</p>
                    <p className="mt-0.5 truncate text-xs text-slate-500">
                      {r.repository} · #{r.prNumber} · {timeAgo(r.createdAt)}
                    </p>

                    <div className="mt-2 flex flex-wrap gap-1.5">
                      {r.status === "completed" && total === 0 && (
                        <span className="rounded-md bg-emerald-500/10 px-2 py-0.5 text-xs text-emerald-300">
                          No issues found
                        </span>
                      )}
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
                  </div>

                  <span
                    className={`shrink-0 rounded-full px-2.5 py-1 text-xs font-medium capitalize ${STATUS_STYLE[r.status]}`}
                  >
                    {r.status}
                  </span>
                </Link>
              </li>
            );
          })}
        </ul>
      )}
    </div>
  );
}