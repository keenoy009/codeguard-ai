"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import { RepoCard, useRepoCards } from "@/lib/useRepoCards";
import { GroupPull, GroupReview } from "@/lib/repos";
import { ReviewStatus } from "@/lib/types";
import { scoreTone, timeAgo } from "@/lib/format";
import { SEVERITY_ORDER, SEVERITY_STYLE } from "@/lib/ui";
import { EmptyBox, ErrorBox, PageHeader } from "@/components/ui";
import { usePolling } from "@/lib/session";

const STATUS_STYLE: Record<ReviewStatus, string> = {
  queued: "bg-slate-500/15 text-slate-300",
  processing: "animate-pulse bg-indigo-500/20 text-indigo-200",
  completed: "bg-emerald-500/15 text-emerald-300",
  failed: "bg-red-500/15 text-red-300",
};

function Chevron({ open }: { open: boolean }) {
  return (
    <svg
      width="16"
      height="16"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="2"
      strokeLinecap="round"
      strokeLinejoin="round"
      className={`shrink-0 text-slate-500 transition-transform ${open ? "rotate-90" : ""}`}
      aria-hidden="true"
    >
      <polyline points="9 18 15 12 9 6" />
    </svg>
  );
}

function Chips({ counts }: { counts: GroupReview["counts"] }) {
  return (
    <>
      {SEVERITY_ORDER.map(
        (sev) =>
          counts[sev] > 0 && (
            <span
              key={sev}
              className={`rounded-md px-2 py-0.5 text-xs ${SEVERITY_STYLE[sev].badge}`}
            >
              {counts[sev]} {sev}
            </span>
          )
      )}
    </>
  );
}

function ReviewRow({ review, latest }: { review: GroupReview; latest: boolean }) {
  const total =
    review.counts.critical +
    review.counts.warning +
    review.counts.suggestion +
    review.counts.optimization;

  return (
    <li>
      <Link
        href={`/reviews/${review.id}`}
        className="flex items-center gap-4 border-t border-white/5 py-3 pl-14 pr-5 transition hover:bg-white/[0.04]"
      >
        <span
          className={`flex h-9 w-9 shrink-0 items-center justify-center rounded-full border border-white/10 bg-white/5 text-sm font-semibold ${scoreTone(review.score)}`}
        >
          {review.score ?? "-"}
        </span>
        <div className="min-w-0 flex-1">
          <p className="text-sm text-slate-200">
            {latest ? "Latest review" : "Earlier review"}
            <span className="text-slate-500"> · {timeAgo(review.createdAt)}</span>
          </p>
          <div className="mt-1 flex flex-wrap gap-1.5">
            {review.status === "completed" && total === 0 && (
              <span className="rounded-md bg-emerald-500/10 px-2 py-0.5 text-xs text-emerald-300">
                No issues found
              </span>
            )}
            <Chips counts={review.counts} />
          </div>
        </div>
        <span
          className={`shrink-0 rounded-full px-2.5 py-1 text-xs font-medium capitalize ${STATUS_STYLE[review.status]}`}
        >
          {review.status}
        </span>
        <span className="text-slate-600">&rsaquo;</span>
      </Link>
    </li>
  );
}

function PullRow({
  pull,
  open,
  onToggle,
}: {
  pull: GroupPull;
  open: boolean;
  onToggle: () => void;
}) {
  const latest = pull.reviews[0] ?? null;

  return (
    <li className="border-t border-white/5">
      <button
        onClick={onToggle}
        className="flex w-full items-center gap-3 py-3 pl-8 pr-5 text-left transition hover:bg-white/[0.03]"
      >
        <Chevron open={open} />
        <div className="min-w-0 flex-1">
          <p className="truncate text-sm text-slate-100">
            <span className="text-slate-500">#{pull.number}</span> {pull.title}
          </p>
          <p className="truncate text-xs text-slate-500">
            {pull.author} · updated {timeAgo(pull.updatedAt)} · {pull.reviews.length} review
            {pull.reviews.length === 1 ? "" : "s"}
          </p>
        </div>
        <span
          className={`flex h-9 w-9 shrink-0 items-center justify-center rounded-full border border-white/10 bg-white/5 text-sm font-semibold ${scoreTone(latest?.score ?? null)}`}
        >
          {latest?.score ?? "-"}
        </span>
        {latest && (
          <span
            className={`hidden shrink-0 rounded-full px-2.5 py-1 text-xs font-medium capitalize sm:inline ${STATUS_STYLE[latest.status]}`}
          >
            {latest.status}
          </span>
        )}
      </button>

      {open && (
        <ul>
          {pull.reviews.map((review, i) => (
            <ReviewRow key={review.id} review={review} latest={i === 0} />
          ))}
        </ul>
      )}
    </li>
  );
}

function RepoSection({
  card,
  pulls,
  open,
  openPulls,
  onToggle,
  onTogglePull,
}: {
  card: RepoCard;
  pulls: GroupPull[];
  open: boolean;
  openPulls: Set<string>;
  onToggle: () => void;
  onTogglePull: (id: string) => void;
}) {
  const stats = card.stats;
  const expandable = pulls.length > 0;

  return (
    <section className="overflow-hidden rounded-2xl border border-white/10 bg-gradient-to-b from-white/[0.06] to-white/[0.015] shadow-xl shadow-black/20">
      <button
        onClick={onToggle}
        disabled={!expandable}
        className="flex w-full items-center gap-4 px-5 py-4 text-left transition enabled:hover:bg-white/[0.03] disabled:cursor-default"
      >
        {expandable ? <Chevron open={open} /> : <span className="w-4 shrink-0" />}

        <div className="min-w-0 flex-1">
          <p className="truncate text-sm font-semibold text-slate-100">{card.name}</p>
          <p className="truncate text-xs text-slate-500">
            {card.fullName}
            {stats
              ? ` · ${stats.pullRequests} PR${stats.pullRequests === 1 ? "" : "s"} · ${stats.reviews} review${stats.reviews === 1 ? "" : "s"}`
              : ""}
            {stats?.lastReviewAt ? ` · last review ${timeAgo(stats.lastReviewAt)}` : ""}
          </p>
        </div>

        {stats?.pending && (
          <span className="hidden shrink-0 animate-pulse rounded-full bg-indigo-500/20 px-2.5 py-1 text-xs text-indigo-200 sm:inline">
            Reviewing
          </span>
        )}
        {stats && stats.critical > 0 && (
          <span className="hidden shrink-0 rounded-md bg-red-500/15 px-2 py-0.5 text-xs text-red-300 sm:inline">
            {stats.critical} critical
          </span>
        )}
        {stats?.averageScore !== null && stats?.averageScore !== undefined ? (
          <div className="shrink-0 text-right">
            <p className={`text-xl font-semibold leading-none ${scoreTone(stats.averageScore)}`}>
              {stats.averageScore}
            </p>
            <p className="mt-1 text-[10px] uppercase tracking-wide text-slate-500">avg score</p>
          </div>
        ) : (
          <span className="shrink-0 text-xs text-slate-500">No reviews yet</span>
        )}
      </button>

      {open && expandable && (
        <ul>
          {pulls.map((pull) => (
            <PullRow
              key={pull.id}
              pull={pull}
              open={openPulls.has(pull.id)}
              onToggle={() => onTogglePull(pull.id)}
            />
          ))}
        </ul>
      )}
    </section>
  );
}

export default function ReviewsPage() {
  const { cards, error, githubNote, reload } = useRepoCards();
  const [query, setQuery] = useState("");
  const [repoFilter, setRepoFilter] = useState<string | null>(null);
  const [openRepos, setOpenRepos] = useState<Set<string>>(new Set());
  const [openPulls, setOpenPulls] = useState<Set<string>>(new Set());
  const initialised = useRef(false);

  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    const q = params.get("q");
    const repo = params.get("repo");
    if (q) setQuery(q);
    if (repo) setRepoFilter(repo);
  }, []);

  // Open the requested repository, or the first one that has reviews
  useEffect(() => {
    if (!cards || initialised.current) return;
    initialised.current = true;
    const target = repoFilter ?? cards.find((c) => (c.stats?.reviews ?? 0) > 0)?.fullName;
    if (target) setOpenRepos(new Set([target]));
  }, [cards, repoFilter]);

  const pending = cards?.some((c) => c.stats?.pending) ?? false;

  // New pull requests show up on their own: fast while a review runs, slowly otherwise
  usePolling(reload, pending ? 4000 : 20000);

  const needle = query.trim().toLowerCase();

  const visible = useMemo(() => {
    if (!cards) return [];
    return cards.flatMap((card) => {
      if (repoFilter && card.fullName !== repoFilter) return [];
      const all = card.group?.pullRequests ?? [];
      if (!needle) return [{ card, pulls: all }];

      const repoMatch = card.fullName.toLowerCase().includes(needle);
      const pulls = all.filter(
        (p) => repoMatch || `#${p.number} ${p.title} ${p.author}`.toLowerCase().includes(needle)
      );
      return repoMatch || pulls.length > 0 ? [{ card, pulls }] : [];
    });
  }, [cards, needle, repoFilter]);

  function toggle(set: Set<string>, value: string): Set<string> {
    const next = new Set(set);
    if (next.has(value)) next.delete(value);
    else next.add(value);
    return next;
  }

  function expandAll() {
    setOpenRepos(new Set(visible.filter((v) => v.pulls.length > 0).map((v) => v.card.fullName)));
    setOpenPulls(new Set(visible.flatMap((v) => v.pulls.map((p) => p.id))));
  }

  function collapseAll() {
    setOpenRepos(new Set());
    setOpenPulls(new Set());
  }

  function clearFilters() {
    setQuery("");
    setRepoFilter(null);
    window.history.replaceState(null, "", "/reviews");
  }

  if (error) return <ErrorBox message={error} />;
  if (!cards) {
    return (
      <div className="mx-auto max-w-5xl space-y-3">
        <div className="skeleton h-8 w-40" />
        <div className="skeleton h-4 w-96" />
        {[0, 1, 2, 3].map((i) => (
          <div key={i} className="skeleton h-16 rounded-2xl" />
        ))}
      </div>
    );
  }

  const filtering = needle.length > 0 || repoFilter !== null;
  const reviewedRepos = cards.filter((c) => (c.stats?.reviews ?? 0) > 0).length;

  return (
    <div className="mx-auto max-w-5xl">
      <PageHeader
        title="Reviews"
        subtitle={`${reviewedRepos} of ${cards.length} repositories have reviews. Open a repository, then a pull request, to see its reviews.`}
      />

      <div className="mb-4 flex flex-wrap items-center gap-2">
        <button
          onClick={expandAll}
          className="rounded-lg border border-white/10 px-3 py-1.5 text-xs text-slate-300 transition hover:bg-white/5"
        >
          Expand all
        </button>
        <button
          onClick={collapseAll}
          className="rounded-lg border border-white/10 px-3 py-1.5 text-xs text-slate-300 transition hover:bg-white/5"
        >
          Collapse all
        </button>
      </div>

      {filtering && (
        <div className="mb-4 flex items-center justify-between gap-3 rounded-xl border border-indigo-400/30 bg-indigo-500/10 px-4 py-2.5 text-sm text-indigo-200">
          <span className="min-w-0 truncate">
            {repoFilter ? `Repository: ${repoFilter}` : ""}
            {repoFilter && needle ? " · " : ""}
            {needle ? `Search: "${query.trim()}"` : ""}
          </span>
          <button onClick={clearFilters} className="shrink-0 text-xs text-indigo-300 hover:text-white">
            Clear
          </button>
        </div>
      )}

      {githubNote && (
        <p className="mb-4 rounded-xl border border-amber-400/30 bg-amber-400/10 px-4 py-3 text-sm text-amber-200">
          {githubNote}
        </p>
      )}

      {visible.length === 0 ? (
        <EmptyBox
          title={filtering ? "No reviews match your search." : "No repositories yet."}
          hint={
            filtering
              ? "Clear the search to see everything."
              : "Connect GitHub in Settings, then turn on reviews for a repository on the Repositories page."
          }
        />
      ) : (
        <div className="space-y-4">
          {visible.map(({ card, pulls }) => (
            <RepoSection
              key={card.fullName}
              card={card}
              pulls={pulls}
              open={needle.length > 0 || openRepos.has(card.fullName)}
              openPulls={openPulls}
              onToggle={() => setOpenRepos((s) => toggle(s, card.fullName))}
              onTogglePull={(id) => setOpenPulls((s) => toggle(s, id))}
            />
          ))}
        </div>
      )}
    </div>
  );
}