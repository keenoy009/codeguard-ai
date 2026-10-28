"use client";

import { useMemo, useState } from "react";
import Link from "next/link";
import { RepoCard, useRepoCards } from "@/lib/useRepoCards";
import { scoreTone, timeAgo } from "@/lib/format";
import { EmptyBox, ErrorBox, PageHeader } from "@/components/ui";
import Sparkline from "@/components/Sparkline";

function AnalyticsCard({ card }: { card: RepoCard }) {
  const { stats, group } = card;
  const hasData = !!group && (stats?.completed ?? 0) > 0;
  const avg = stats?.averageScore ?? null;

  const figures = [
    { label: "Reviews", value: stats?.completed ?? 0, tone: "text-slate-100" },
    { label: "Issues", value: stats?.issues ?? 0, tone: "text-slate-100" },
    {
      label: "Critical",
      value: stats?.critical ?? 0,
      tone: (stats?.critical ?? 0) > 0 ? "text-red-400" : "text-slate-100",
    },
  ];

  const body = (
    <>
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0">
          <h2 className="truncate text-base font-semibold text-slate-100">{card.name}</h2>
          <p className="mt-0.5 truncate text-xs text-slate-500">{card.fullName}</p>
        </div>
        <div className="shrink-0 text-right">
          <p className={`text-2xl font-semibold leading-none ${scoreTone(avg)}`}>
            {avg === null ? "-" : avg}
          </p>
          <p className="mt-1 text-[10px] uppercase tracking-wide text-slate-500">avg score</p>
        </div>
      </div>

      <div className="mt-4 rounded-xl border border-white/10 bg-black/20 px-4 py-3">
        <Sparkline scores={stats?.scores ?? []} />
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
        {stats?.lastReviewAt ? `Last review ${timeAgo(stats.lastReviewAt)}` : "No completed reviews yet"}
      </p>

      <p
        className={`mt-auto pt-4 text-sm font-medium ${hasData ? "text-indigo-300" : "text-slate-600"}`}
      >
        {hasData ? "View analytics \u2192" : "Analytics appear after a review"}
      </p>
    </>
  );

  const base =
    "flex h-full flex-col rounded-2xl border border-white/10 bg-gradient-to-b from-white/[0.06] to-white/[0.015] p-5 shadow-xl shadow-black/20";

  return hasData ? (
    <Link
      href={`/analytics/${group.id}`}
      className={`${base} transition hover:border-indigo-400/40 hover:bg-white/[0.04]`}
    >
      {body}
    </Link>
  ) : (
    <div className={`${base} opacity-60`}>{body}</div>
  );
}

export default function AnalyticsPage() {
  const { cards, error, githubNote } = useRepoCards();
  const [query, setQuery] = useState("");

  const shown = useMemo(() => {
    if (!cards) return [];
    const needle = query.trim().toLowerCase();
    return cards.filter((c) => !needle || c.fullName.toLowerCase().includes(needle));
  }, [cards, query]);

  if (error) return <ErrorBox message={error} />;
  if (!cards) return <p className="text-sm text-slate-500">Loading analytics...</p>;

  const withData = cards.filter((c) => (c.stats?.completed ?? 0) > 0).length;

  return (
    <div className="mx-auto max-w-6xl">
      <PageHeader
        title="Analytics"
        subtitle={`Choose a repository to see its analytics. ${withData} of ${cards.length} have review data.`}
      />

      {githubNote && (
        <p className="mb-4 rounded-xl border border-amber-400/30 bg-amber-400/10 px-4 py-3 text-sm text-amber-200">
          {githubNote}
        </p>
      )}

      <input
        value={query}
        onChange={(e) => setQuery(e.target.value)}
        placeholder="Search repositories..."
        className="mb-6 w-full rounded-xl border border-white/10 bg-white/5 px-4 py-2.5 text-sm text-slate-100 placeholder-slate-500 outline-none transition focus:border-indigo-400/60 focus:bg-white/10 sm:w-72"
      />

      {shown.length === 0 ? (
        <EmptyBox
          title="No repositories match."
          hint="Connect GitHub in Settings, or try a different search."
        />
      ) : (
        <div className="grid auto-rows-fr gap-4 sm:grid-cols-2 xl:grid-cols-3">
          {shown.map((card) => (
            <AnalyticsCard key={card.fullName} card={card} />
          ))}
        </div>
      )}
    </div>
  );
}