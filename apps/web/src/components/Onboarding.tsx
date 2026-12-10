"use client";

import Link from "next/link";
import { useSession } from "@/lib/session";
import { GithubMark, Icon } from "./Icon";

// Setup checklist shown on the dashboard until the first review exists.
// Three steps only: connect GitHub, reviews on, open a pull request.
export function Onboarding({ hasReviews }: { hasReviews: boolean }) {
  const { github, syncing, connectGithub, syncRepos } = useSession();
  const connected = !!github?.connected && !github.needsReconnect;
  const active = github?.activeRepos ?? 0;

  const steps = [
    {
      title: "Connect GitHub",
      text: connected ? `Connected as @${github?.login}` : "One click. Approve access on GitHub and come back.",
      done: connected,
    },
    {
      title: "Reviews turned on",
      text: syncing
        ? "Adding CodeGuard to your repositories..."
        : active > 0
          ? `${active} ${active === 1 ? "repository is" : "repositories are"} reviewed automatically`
          : connected
            ? "No repositories you administer yet. Create one, then press Sync."
            : "Happens automatically after connecting.",
      done: active > 0,
    },
    {
      title: "Open a pull request",
      text: hasReviews
        ? "Your first review is in."
        : "Push a branch and open a pull request. The review appears here within a minute.",
      done: hasReviews,
    },
  ];
  const doneCount = steps.filter((s) => s.done).length;
  const current = steps.findIndex((s) => !s.done);

  return (
    <section className="relative overflow-hidden rounded-3xl border border-white/10 bg-gradient-to-br from-indigo-500/[0.12] via-[#0b1122] to-[#0b1122] p-6 sm:p-8">
      <div className="pointer-events-none absolute -right-24 -top-24 h-72 w-72 rounded-full bg-violet-600/20 blur-3xl" />
      <div className="relative flex flex-wrap items-start justify-between gap-4">
        <div>
          <p className="text-xs font-semibold uppercase tracking-[0.14em] text-indigo-300">Get started</p>
          <h2 className="mt-2 text-xl font-semibold text-white">Three steps to your first AI review</h2>
        </div>
        <div className="flex items-center gap-3">
          <div className="h-1.5 w-32 overflow-hidden rounded-full bg-white/10">
            <div
              className="h-full rounded-full bg-gradient-to-r from-indigo-400 to-violet-400 transition-all duration-700"
              style={{ width: `${(doneCount / steps.length) * 100}%` }}
            />
          </div>
          <span className="text-xs tabular-nums text-slate-400">
            {doneCount}/{steps.length}
          </span>
        </div>
      </div>

      <ol className="relative mt-6 grid gap-3 lg:grid-cols-3">
        {steps.map((s, i) => {
          const isCurrent = i === current;
          return (
            <li
              key={s.title}
              className={`rounded-2xl border p-5 transition ${
                isCurrent
                  ? "border-indigo-400/40 bg-indigo-500/10 shadow-lg shadow-indigo-950/40"
                  : "border-white/10 bg-white/[0.02]"
              }`}
            >
              <div className="flex items-center gap-3">
                <span
                  className={`flex h-7 w-7 items-center justify-center rounded-full text-xs font-semibold ${
                    s.done
                      ? "bg-emerald-500 text-[#06130d]"
                      : isCurrent
                        ? "bg-indigo-500 text-white"
                        : "bg-white/10 text-slate-400"
                  }`}
                >
                  {s.done ? <Icon name="check" size={14} strokeWidth={3} /> : i + 1}
                </span>
                <p className={`text-sm font-medium ${s.done ? "text-slate-300" : "text-white"}`}>{s.title}</p>
              </div>
              <p className="mt-3 text-xs leading-relaxed text-slate-400">{s.text}</p>

              {i === 0 && !connected && (
                <button
                  onClick={connectGithub}
                  className="mt-4 flex items-center gap-2 rounded-lg bg-white px-3.5 py-2 text-xs font-semibold text-slate-900 transition hover:bg-slate-200"
                >
                  <GithubMark size={14} /> {github?.needsReconnect ? "Reconnect GitHub" : "Connect GitHub"}
                </button>
              )}
              {i === 1 && connected && active === 0 && !syncing && (
                <button
                  onClick={() => syncRepos({ force: true })}
                  className="mt-4 flex items-center gap-2 rounded-lg border border-white/15 px-3.5 py-2 text-xs font-medium text-slate-200 transition hover:bg-white/5"
                >
                  <Icon name="refresh" size={13} /> Sync repositories
                </button>
              )}
              {i === 1 && syncing && (
                <span className="mt-4 flex items-center gap-2 text-xs text-amber-200">
                  <span className="h-3 w-3 animate-spin rounded-full border-2 border-amber-300/30 border-t-amber-300" />
                  Working...
                </span>
              )}
              {i === 2 && active > 0 && !hasReviews && (
                <Link
                  href="/repositories"
                  className="mt-4 inline-flex items-center gap-2 rounded-lg border border-white/15 px-3.5 py-2 text-xs font-medium text-slate-200 transition hover:bg-white/5"
                >
                  See repositories <Icon name="arrowRight" size={13} />
                </Link>
              )}
            </li>
          );
        })}
      </ol>
    </section>
  );
}
