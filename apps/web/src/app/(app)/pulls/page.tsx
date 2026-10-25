"use client";

import Link from "next/link";
import { ReviewStatus, Severity } from "@/lib/types";
import { useApi } from "@/lib/useApi";
import { scoreTone, timeAgo } from "@/lib/format";
import { SEVERITY_ORDER, SEVERITY_STYLE } from "@/lib/ui";
import { EmptyBox, ErrorBox, PageHeader } from "@/components/ui";

interface PullItem {
  id: string;
  number: number;
  title: string;
  author: string;
  repository: string;
  updatedAt: string;
  reviewCount: number;
  latest: {
    id: string;
    status: ReviewStatus;
    score: number | null;
    counts: Record<Severity, number>;
  } | null;
}

const STATUS_STYLE: Record<ReviewStatus, string> = {
  queued: "bg-slate-500/15 text-slate-300",
  processing: "animate-pulse bg-indigo-500/20 text-indigo-200",
  completed: "bg-emerald-500/15 text-emerald-300",
  failed: "bg-red-500/15 text-red-300",
};

export default function PullRequestsPage() {
  const { data, error } = useApi<{ pulls: PullItem[] }>("/api/pulls");

  if (error) return <ErrorBox message={error} />;
  if (!data) return <p className="text-sm text-slate-500">Loading pull requests...</p>;

  return (
    <div className="mx-auto max-w-5xl">
      <PageHeader
        title="Pull requests"
        subtitle="Pull requests CodeGuard has seen, with the result of their latest review."
      />

      {data.pulls.length === 0 ? (
        <EmptyBox
          title="No pull requests yet."
          hint="Open a pull request in a repo you own, with the CodeGuard webhook set up."
        />
      ) : (
        <ul className="space-y-3">
          {data.pulls.map((p) => {
            const row = (
              <div className="flex items-center gap-5 rounded-xl border border-white/10 bg-white/[0.03] px-5 py-4 transition hover:border-indigo-400/40 hover:bg-white/[0.05]">
                <div className="w-14 shrink-0 text-center">
                  <div className={`text-2xl font-semibold ${scoreTone(p.latest?.score ?? null)}`}>
                    {p.latest?.score ?? "-"}
                  </div>
                  <div className="text-[10px] uppercase tracking-wide text-slate-500">score</div>
                </div>

                <div className="min-w-0 flex-1">
                  <p className="truncate text-sm font-medium text-slate-100">
                    <span className="text-slate-500">#{p.number}</span> {p.title}
                  </p>
                  <p className="mt-0.5 truncate text-xs text-slate-500">
                    {p.repository} · {p.author} · updated {timeAgo(p.updatedAt)} · {p.reviewCount}{" "}
                    review{p.reviewCount === 1 ? "" : "s"}
                  </p>
                  {p.latest && (
                    <div className="mt-2 flex flex-wrap gap-1.5">
                      {SEVERITY_ORDER.map(
                        (sev) =>
                          p.latest!.counts[sev] > 0 && (
                            <span
                              key={sev}
                              className={`rounded-md px-2 py-0.5 text-xs ${SEVERITY_STYLE[sev].badge}`}
                            >
                              {p.latest!.counts[sev]} {sev}
                            </span>
                          )
                      )}
                    </div>
                  )}
                </div>

                {p.latest && (
                  <span
                    className={`shrink-0 rounded-full px-2.5 py-1 text-xs font-medium capitalize ${STATUS_STYLE[p.latest.status]}`}
                  >
                    {p.latest.status}
                  </span>
                )}
              </div>
            );

            return (
              <li key={p.id}>
                {p.latest ? <Link href={`/reviews/${p.latest.id}`}>{row}</Link> : row}
              </li>
            );
          })}
        </ul>
      )}
    </div>
  );
}