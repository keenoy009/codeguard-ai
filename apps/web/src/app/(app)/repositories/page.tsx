"use client";

import { useEffect, useState } from "react";
import { apiFetch, ApiError } from "@/lib/api";
import { scoreTone, timeAgo } from "@/lib/format";
import { barTone } from "@/lib/ui";
import { EmptyBox, ErrorBox, PageHeader } from "@/components/ui";

interface RepoStats {
  fullName: string;
  name: string;
  pullRequests: number;
  reviews: number;
  averageScore: number | null;
  lastReviewAt: string | null;
}

interface GithubRepo {
  id: number;
  name: string;
  fullName: string;
  language: string | null;
  stars: number;
}

interface RepoCard {
  fullName: string;
  name: string;
  language: string | null;
  stars: number | null;
  stats: RepoStats | null;
}

export default function RepositoriesPage() {
  const [stats, setStats] = useState<RepoStats[] | null>(null);
  const [github, setGithub] = useState<GithubRepo[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [githubNote, setGithubNote] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;

    apiFetch<{ repositories: RepoStats[] }>("/api/repos-overview")
      .then((d) => {
        if (!cancelled) setStats(d.repositories);
      })
      .catch((err) => {
        if (!cancelled) {
          setError(err instanceof ApiError ? err.message : "Could not load repositories");
        }
      });

    apiFetch<{ repositories: GithubRepo[] }>("/api/repositories")
      .then((d) => {
        if (!cancelled) setGithub(d.repositories);
      })
      .catch((err) => {
        if (cancelled) return;
        setGithub([]);
        setGithubNote(
          err instanceof ApiError && err.code === "GITHUB_RECONNECT_REQUIRED"
            ? "Reconnect GitHub in Settings to also list your other repositories."
            : "Could not load your GitHub repositories."
        );
      });

    return () => {
      cancelled = true;
    };
  }, []);

  if (error) return <ErrorBox message={error} />;
  if (!stats || !github) return <p className="text-sm text-slate-500">Loading repositories...</p>;

  const map = new Map<string, RepoCard>();
  for (const g of github) {
    map.set(g.fullName, {
      fullName: g.fullName,
      name: g.name,
      language: g.language,
      stars: g.stars,
      stats: null,
    });
  }
  for (const s of stats) {
    const existing = map.get(s.fullName);
    map.set(s.fullName, {
      fullName: s.fullName,
      name: s.name,
      language: existing?.language ?? null,
      stars: existing?.stars ?? null,
      stats: s,
    });
  }

  const cards = Array.from(map.values()).sort((a, b) => {
    if (!!a.stats !== !!b.stats) return a.stats ? -1 : 1;
    const at = a.stats?.lastReviewAt ? new Date(a.stats.lastReviewAt).getTime() : 0;
    const bt = b.stats?.lastReviewAt ? new Date(b.stats.lastReviewAt).getTime() : 0;
    return bt - at || a.name.localeCompare(b.name);
  });

  return (
    <div className="mx-auto max-w-6xl">
      <PageHeader
        title="Repositories"
        subtitle="Your repositories and how their pull requests are doing."
      />

      {githubNote && (
        <p className="mb-4 rounded-lg border border-amber-400/30 bg-amber-400/10 px-4 py-3 text-sm text-amber-200">
          {githubNote}
        </p>
      )}

      {cards.length === 0 ? (
        <EmptyBox
          title="No repositories yet."
          hint="Connect GitHub in Settings, then add the webhook to a repository."
        />
      ) : (
        <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3">
          {cards.map((c) => (
            <article
              key={c.fullName}
              className="rounded-xl border border-white/10 bg-white/[0.03] p-5"
            >
              <div className="flex items-start justify-between gap-3">
                <h2 className="min-w-0 truncate text-sm font-semibold text-slate-100">{c.name}</h2>
                <span
                  className={`shrink-0 rounded-full px-2 py-0.5 text-[11px] ${
                    c.stats
                      ? "bg-emerald-500/15 text-emerald-300"
                      : "bg-slate-500/15 text-slate-400"
                  }`}
                >
                  {c.stats ? "Reviewed" : "No reviews yet"}
                </span>
              </div>

              <p className="mt-1 truncate text-xs text-slate-500">{c.fullName}</p>

              <p className="mt-3 flex items-center gap-3 text-xs text-slate-400">
                {c.language && (
                  <span className="flex items-center gap-1.5">
                    <span className="h-2 w-2 rounded-full bg-indigo-400" />
                    {c.language}
                  </span>
                )}
                {c.stars !== null && <span>★ {c.stars}</span>}
              </p>

              {c.stats && (
                <div className="mt-4 border-t border-white/10 pt-4">
                  <div className="flex items-end justify-between">
                    <div>
                      <p className="text-[11px] text-slate-500">Health (avg. score)</p>
                      <p className={`text-2xl font-semibold ${scoreTone(c.stats.averageScore)}`}>
                        {c.stats.averageScore === null ? "-" : `${c.stats.averageScore}%`}
                      </p>
                    </div>
                    <div className="text-right text-xs text-slate-400">
                      <p>
                        {c.stats.pullRequests} PR{c.stats.pullRequests === 1 ? "" : "s"} ·{" "}
                        {c.stats.reviews} review{c.stats.reviews === 1 ? "" : "s"}
                      </p>
                      {c.stats.lastReviewAt && (
                        <p className="mt-0.5 text-slate-500">
                          Last review {timeAgo(c.stats.lastReviewAt)}
                        </p>
                      )}
                    </div>
                  </div>
                  {c.stats.averageScore !== null && (
                    <div className="mt-3 h-1.5 rounded-full bg-white/10">
                      <div
                        className={`h-1.5 rounded-full ${barTone(c.stats.averageScore)}`}
                        style={{ width: `${c.stats.averageScore}%` }}
                      />
                    </div>
                  )}
                </div>
              )}
            </article>
          ))}
        </div>
      )}
    </div>
  );
}