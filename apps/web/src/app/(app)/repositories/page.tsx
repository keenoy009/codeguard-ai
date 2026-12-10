"use client";

import { useMemo, useState } from "react";
import { apiFetch, ApiError } from "@/lib/api";
import Link from "next/link";
import { RepoCard, useRepoCards } from "@/lib/useRepoCards";
import { languageColor } from "@/lib/repos";
import { scoreTone, timeAgo } from "@/lib/format";
import { barTone } from "@/lib/ui";
import { EmptyBox, ErrorBox, PageHeader, StatCard } from "@/components/ui";
import { usePolling, useSession } from "@/lib/session";
import { GithubMark, Icon } from "@/components/Icon";
import Sparkline from "@/components/Sparkline";

type Filter = "all" | "reviewed" | "unreviewed";
type Sort = "activity" | "name" | "health" | "issues";

const FILTERS: { key: Filter; label: string }[] = [
  { key: "all", label: "All" },
  { key: "reviewed", label: "Reviewed" },
  { key: "unreviewed", label: "Not reviewed" },
];

function RepoCardView({ card, onChanged }: { card: RepoCard; onChanged: () => Promise<void> }) {
  const { stats, group } = card;
  const enabled = group?.webhookEnabled ?? false;
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);

  // CodeGuard creates or removes the GitHub webhook itself
  async function setReviews(on: boolean) {
    setBusy(true);
    setProblem(null);
    try {
      await apiFetch(`/api/repositories/${card.owner}/${card.name}/webhook`, {
        method: on ? "POST" : "DELETE",
      });
      await onChanged();
    } catch (err) {
      setProblem(err instanceof ApiError ? err.message : "Something went wrong");
    } finally {
      setBusy(false);
    }
  }
  const hasReviews = (stats?.reviews ?? 0) > 0;
  const hasData = (stats?.completed ?? 0) > 0;
  const avg = stats?.averageScore ?? null;

  const pill = stats?.pending
    ? { text: "Reviewing", cls: "animate-pulse bg-indigo-500/20 text-indigo-200" }
    : hasReviews
      ? { text: "Reviewed", cls: "bg-emerald-500/15 text-emerald-300" }
      : enabled
        ? { text: "Reviews on", cls: "bg-indigo-500/15 text-indigo-200" }
        : { text: "Reviews off", cls: "bg-slate-500/15 text-slate-400" };

  const figures = [
    { label: "PRs", value: stats?.pullRequests ?? 0, tone: "text-slate-100" },
    { label: "Reviews", value: stats?.reviews ?? 0, tone: "text-slate-100" },
    {
      label: "Critical",
      value: stats?.critical ?? 0,
      tone: (stats?.critical ?? 0) > 0 ? "text-red-400" : "text-slate-100",
    },
  ];

  const buttonBase =
    "rounded-xl px-3 py-2 text-center text-xs font-medium transition";

  return (
    <article className="flex h-full flex-col rounded-2xl border border-white/10 bg-gradient-to-b from-white/[0.06] to-white/[0.015] p-5 shadow-xl shadow-black/20 transition hover:border-indigo-400/40">
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0">
          <h2 className="truncate text-base font-semibold text-slate-100">{card.name}</h2>
          <a
            href={`https://github.com/${card.fullName}`}
            target="_blank"
            rel="noopener noreferrer"
            className="mt-0.5 block truncate text-xs text-slate-500 transition hover:text-slate-300"
          >
            {card.fullName} &#8599;
          </a>
        </div>
        <span className={`shrink-0 rounded-full px-2.5 py-1 text-[11px] font-medium ${pill.cls}`}>
          {pill.text}
        </span>
      </div>

      <div className="mt-3 flex h-5 items-center gap-4 text-xs text-slate-400">
        {card.language && (
          <span className="flex items-center gap-1.5">
            <span
              className="h-2.5 w-2.5 rounded-full"
              style={{ background: languageColor(card.language) }}
            />
            {card.language}
          </span>
        )}
        {card.stars !== null && <span>&#9733; {card.stars}</span>}
        {card.pushedAt && <span className="truncate">Updated {timeAgo(card.pushedAt)}</span>}
      </div>

      <div className="mt-4 rounded-xl border border-white/10 bg-black/20 p-4">
        <div className="flex items-center gap-4">
          <div className="w-20 shrink-0">
            <p className="text-[11px] text-slate-500">Health</p>
            <p className={`text-3xl font-semibold ${scoreTone(avg)}`}>{avg === null ? "-" : avg}</p>
          </div>
          <div className="min-w-0 flex-1">
            <Sparkline scores={stats?.scores ?? []} />
          </div>
        </div>
        <div className="mt-3 h-1.5 rounded-full bg-white/10">
          {avg !== null && (
            <div className={`h-1.5 rounded-full ${barTone(avg)}`} style={{ width: `${avg}%` }} />
          )}
        </div>
      </div>

      <dl className="mt-4 grid grid-cols-3 gap-2 text-center">
        {figures.map((f) => (
          <div key={f.label} className="rounded-xl bg-white/[0.03] py-2">
            <dd className={`text-lg font-semibold ${f.tone}`}>{f.value}</dd>
            <dt className="text-[11px] text-slate-500">{f.label}</dt>
          </div>
        ))}
      </dl>

      <p className="mt-3 h-4 truncate text-xs text-slate-500">
        {stats?.lastReviewAt
          ? `Last review ${timeAgo(stats.lastReviewAt)}`
          : enabled
            ? "Open or update a pull request to get a review"
            : "Turn on reviews to start"}
      </p>

      {problem && <p className="mt-2 text-xs text-red-300">{problem}</p>}

      <div className="mt-4 flex items-center justify-between rounded-xl border border-white/10 bg-white/[0.02] px-3.5 py-2.5">
        <span className="flex items-center gap-2 text-xs text-slate-300">
          {busy ? (
            <span className="h-3 w-3 animate-spin rounded-full border-2 border-indigo-300/30 border-t-indigo-300" />
          ) : (
            <span className={`h-2 w-2 rounded-full ${enabled ? "bg-emerald-400" : "bg-slate-600"}`} />
          )}
          Automatic reviews
        </span>
        <button
          type="button"
          role="switch"
          aria-checked={enabled}
          aria-label={`Automatic reviews for ${card.fullName}`}
          disabled={busy}
          onClick={() => setReviews(!enabled)}
          className={`relative inline-flex h-5 w-9 shrink-0 items-center rounded-full transition disabled:opacity-50 ${
            enabled ? "bg-gradient-to-r from-indigo-500 to-violet-500" : "bg-white/10"
          }`}
        >
          <span
            className={`inline-block h-4 w-4 rounded-full bg-white shadow transition-transform ${
              enabled ? "translate-x-[18px]" : "translate-x-0.5"
            }`}
          />
        </button>
      </div>

      <div className="mt-auto grid grid-cols-2 gap-2 pt-4">
        {hasReviews ? (
          <Link
            href={`/reviews?repo=${encodeURIComponent(card.fullName)}`}
            className={`${buttonBase} border border-white/10 text-slate-200 hover:bg-white/5`}
          >
            Reviews
          </Link>
        ) : (
          <span className={`${buttonBase} cursor-not-allowed border border-white/5 text-slate-600`}>
            Reviews
          </span>
        )}
        {group && hasData ? (
          <Link
            href={`/analytics/${group.id}`}
            className={`${buttonBase} bg-gradient-to-r from-indigo-500 to-violet-600 text-white shadow-lg shadow-indigo-900/40 hover:brightness-110`}
          >
            Analytics
          </Link>
        ) : (
          <span className={`${buttonBase} cursor-not-allowed border border-white/5 text-slate-600`}>
            Analytics
          </span>
        )}
      </div>
    </article>
  );
}

export default function RepositoriesPage() {
  const { cards, error, githubNote, reload } = useRepoCards();
  const { github, syncing, syncRepos, connectGithub } = useSession();
  const [query, setQuery] = useState("");
  usePolling(reload, 30000);
  const [filter, setFilter] = useState<Filter>("all");
  const [sort, setSort] = useState<Sort>("activity");

  const shown = useMemo(() => {
    if (!cards) return [];
    const needle = query.trim().toLowerCase();

    let list = cards.filter(
      (c) =>
        !needle ||
        c.fullName.toLowerCase().includes(needle) ||
        (c.language ?? "").toLowerCase().includes(needle)
    );
    if (filter === "reviewed") list = list.filter((c) => (c.stats?.reviews ?? 0) > 0);
    if (filter === "unreviewed") list = list.filter((c) => (c.stats?.reviews ?? 0) === 0);

    const sorted = [...list];
    if (sort === "name") sorted.sort((a, b) => a.name.localeCompare(b.name));
    // Lowest health first: the repositories that need attention
    if (sort === "health") {
      sorted.sort(
        (a, b) =>
          (a.stats?.averageScore ?? Number.POSITIVE_INFINITY) -
          (b.stats?.averageScore ?? Number.POSITIVE_INFINITY)
      );
    }
    if (sort === "issues") {
      sorted.sort((a, b) => (b.stats?.critical ?? 0) - (a.stats?.critical ?? 0));
    }
    return sorted;
  }, [cards, query, filter, sort]);

  if (error) return <ErrorBox message={error} />;
  if (!cards) {
    return (
      <div className="mx-auto max-w-6xl">
        <div className="skeleton h-8 w-48" />
        <div className="mt-6 grid gap-4 sm:grid-cols-2 xl:grid-cols-3">
          {[0, 1, 2, 3, 4, 5].map((i) => (
            <div key={i} className="skeleton h-48 rounded-2xl" />
          ))}
        </div>
      </div>
    );
  }
  const connected = !!github?.connected && !github.needsReconnect;
  const activeCount = cards.filter((c) => c.group?.webhookEnabled).length;

  const reviewedCount = cards.filter((c) => (c.stats?.reviews ?? 0) > 0).length;
  const scores = cards
    .map((c) => c.stats?.averageScore)
    .filter((s): s is number => s !== null && s !== undefined);
  const avgHealth =
    scores.length > 0 ? Math.round(scores.reduce((sum, s) => sum + s, 0) / scores.length) : null;
  const totalReviews = cards.reduce((sum, c) => sum + (c.stats?.reviews ?? 0), 0);
  const totalCritical = cards.reduce((sum, c) => sum + (c.stats?.critical ?? 0), 0);

  return (
    <div className="mx-auto max-w-6xl">
      <PageHeader
        title="Repositories"
        subtitle="Your repositories and how their pull requests are doing."
      />

      <div className="mb-6 flex flex-wrap items-center gap-4 rounded-2xl border border-white/10 bg-gradient-to-r from-indigo-500/10 via-white/[0.02] to-transparent px-5 py-4">
        <span
          className={`flex h-10 w-10 shrink-0 items-center justify-center rounded-xl ${
            connected ? "bg-emerald-500/15 text-emerald-300" : "bg-white/10 text-slate-300"
          }`}
        >
          <Icon name={connected ? "bolt" : "integrations"} size={18} />
        </span>
        <div className="min-w-0 flex-1">
          <p className="text-sm font-medium text-slate-100">
            {!connected
              ? "Connect GitHub to review pull requests automatically"
              : syncing
                ? "Turning on reviews for your repositories..."
                : `Automatic reviews are on for ${activeCount} ${activeCount === 1 ? "repository" : "repositories"}`}
          </p>
          <p className="mt-0.5 text-xs text-slate-500">
            {connected
              ? "New repositories you create are added automatically. Turn a repository off below to skip it."
              : "One click, then every pull request you open is reviewed. No webhook setup."}
          </p>
        </div>
        {connected ? (
          <button
            onClick={async () => {
              await syncRepos({ force: true });
              reload();
            }}
            disabled={syncing}
            className="flex items-center gap-2 rounded-xl border border-white/10 px-3.5 py-2 text-xs font-medium text-slate-200 transition hover:bg-white/5 disabled:opacity-60"
          >
            <Icon name="refresh" size={13} className={syncing ? "animate-spin" : ""} />
            Sync now
          </button>
        ) : (
          <button
            onClick={connectGithub}
            className="flex items-center gap-2 rounded-xl bg-white px-3.5 py-2 text-xs font-semibold text-slate-900 transition hover:bg-slate-200"
          >
            <GithubMark size={14} /> Connect GitHub
          </button>
        )}
      </div>

      <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <StatCard
          label="Repositories"
          value={String(cards.length)}
          tone="text-white"
          icon="repos"
          hint={`${reviewedCount} with reviews`}
        />
        <StatCard
          label="Total reviews"
          value={String(totalReviews)}
          tone="text-white"
          icon="reviews"
        />
        <StatCard
          label="Average health"
          value={avgHealth === null ? "-" : String(avgHealth)}
          tone={scoreTone(avgHealth)}
          icon="score"
          accent="emerald"
          hint="Across reviewed repositories"
        />
        <StatCard
          label="Critical issues"
          value={String(totalCritical)}
          tone={totalCritical > 0 ? "text-red-400" : "text-emerald-400"}
          icon="critical"
          accent={totalCritical > 0 ? "red" : "emerald"}
          hint={totalCritical > 0 ? "Needs attention" : "All clear"}
        />
      </div>

      {githubNote && connected && (
        <p className="mt-4 rounded-xl border border-amber-400/30 bg-amber-400/10 px-4 py-3 text-sm text-amber-200">
          {githubNote}
        </p>
      )}

      <div className="mt-6 flex flex-wrap items-center gap-3">
        <input
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          placeholder="Search repositories..."
          className="w-full rounded-xl border border-white/10 bg-white/5 px-4 py-2.5 text-sm text-slate-100 placeholder-slate-500 outline-none transition focus:border-indigo-400/60 focus:bg-white/10 sm:w-72"
        />

        <div className="flex rounded-xl bg-white/5 p-1">
          {FILTERS.map((f) => (
            <button
              key={f.key}
              onClick={() => setFilter(f.key)}
              className={`rounded-lg px-3 py-1.5 text-xs transition ${
                filter === f.key
                  ? "bg-indigo-500 font-medium text-white"
                  : "text-slate-400 hover:text-slate-200"
              }`}
            >
              {f.label}
            </button>
          ))}
        </div>

        <select
          value={sort}
          onChange={(e) => setSort(e.target.value as Sort)}
          className="rounded-xl border border-white/10 bg-[#0a0f1c] px-3 py-2.5 text-xs text-slate-300 outline-none focus:border-indigo-400/60 sm:ml-auto"
        >
          <option value="activity">Sort: Recent activity</option>
          <option value="name">Sort: Name</option>
          <option value="health">Sort: Lowest health first</option>
          <option value="issues">Sort: Most critical issues</option>
        </select>
      </div>

      {shown.length === 0 ? (
        <div className="mt-6">
          <EmptyBox
            title="No repositories match."
            hint={
              cards.length === 0
                ? "Connect GitHub in Settings, then turn on reviews for a repository."
                : "Try a different search or filter."
            }
          />
        </div>
      ) : (
        <div className="mt-6 grid auto-rows-fr gap-4 sm:grid-cols-2 xl:grid-cols-3">
          {shown.map((card) => (
            <RepoCardView key={card.fullName} card={card} onChanged={reload} />
          ))}
        </div>
      )}
    </div>
  );
}