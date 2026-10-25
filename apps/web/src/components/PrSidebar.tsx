"use client";

import { Finding, PrDetails } from "@/lib/types";
import { PrFile } from "@/lib/diff";

function SideCard({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <section className="rounded-xl border border-white/10 bg-white/[0.03] p-4">
      <h3 className="mb-3 text-sm font-semibold text-slate-200">{title}</h3>
      {children}
    </section>
  );
}

export function PrInsightsCard({
  pr,
  files,
}: {
  pr: PrDetails | null;
  files: PrFile[] | null;
}) {
  const additions = pr?.additions ?? files?.reduce((sum, f) => sum + f.additions, 0) ?? null;
  const deletions = pr?.deletions ?? files?.reduce((sum, f) => sum + f.deletions, 0) ?? null;
  const changedFiles = pr?.changedFiles ?? files?.length ?? null;
  const lines = additions !== null && deletions !== null ? additions + deletions : null;
  // Rough estimate: about 25 lines of changes read per minute
  const minutes = lines !== null ? Math.max(1, Math.ceil(lines / 25)) : null;

  return (
    <SideCard title="PR insights">
      <ul className="space-y-3 text-sm">
        <li className="flex items-center justify-between">
          <span className="flex gap-3 font-medium">
            <span className="text-emerald-400">+{additions ?? "-"}</span>
            <span className="text-red-400">-{deletions ?? "-"}</span>
          </span>
          <span className="text-xs text-slate-500">
            {lines !== null ? `${lines} lines changed` : ""}
          </span>
        </li>
        <li className="flex justify-between text-slate-300">
          <span>Files changed</span>
          <span className="text-slate-400">{changedFiles ?? "-"}</span>
        </li>
        <li className="flex justify-between text-slate-300">
          <span>Reviewers</span>
          <span className="text-slate-400">{pr ? pr.reviewers.length : "-"}</span>
        </li>
        <li className="flex justify-between text-slate-300">
          <span title="Rough estimate: 25 lines a minute">Estimated read time</span>
          <span className="text-slate-400">{minutes !== null ? `~${minutes} min` : "-"}</span>
        </li>
      </ul>
    </SideCard>
  );
}

export function FileExplorerCard({
  files,
  findings,
  selected,
  onSelect,
}: {
  files: PrFile[];
  findings: Finding[];
  selected: string | null;
  onSelect: (filename: string) => void;
}) {
  return (
    <SideCard title={`File explorer (${files.length})`}>
      <ul className="space-y-1">
        {files.map((f) => {
          const count = findings.filter((x) => x.file === f.filename).length;
          const isSelected = f.filename === selected;
          return (
            <li key={f.filename}>
              <button
                onClick={() => onSelect(f.filename)}
                className={`w-full rounded-lg px-2.5 py-2 text-left transition ${
                  isSelected
                    ? "bg-indigo-500/15 ring-1 ring-inset ring-indigo-400/30"
                    : "hover:bg-white/5"
                }`}
              >
                <span className="block break-all font-mono text-[11px] text-slate-200">
                  {f.filename}
                </span>
                <span className="mt-1 flex items-center gap-2 text-[11px]">
                  <span className="text-emerald-400">+{f.additions}</span>
                  <span className="text-red-400">-{f.deletions}</span>
                  {count > 0 && (
                    <span className="rounded bg-white/10 px-1.5 text-slate-300">
                      {count} finding{count > 1 ? "s" : ""}
                    </span>
                  )}
                </span>
              </button>
            </li>
          );
        })}
      </ul>
    </SideCard>
  );
}

const REVIEWER_STYLE = {
  APPROVED: { label: "Approved", cls: "bg-emerald-500/15 text-emerald-300" },
  CHANGES_REQUESTED: { label: "Requested changes", cls: "bg-violet-500/15 text-violet-300" },
  PENDING: { label: "Review requested", cls: "bg-slate-500/15 text-slate-300" },
} as const;

export function ReviewersCard({ pr }: { pr: PrDetails }) {
  return (
    <SideCard title="Reviewers">
      <ul className="space-y-2.5 text-sm">
        <li className="flex items-center gap-2.5">
          <span className="flex h-7 w-7 items-center justify-center rounded-full bg-gradient-to-br from-indigo-500 to-violet-600">
            <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="white" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round">
              <path d="M12 3l8 3v6c0 4.5-3.2 8.2-8 9-4.8-.8-8-4.5-8-9V6l8-3z" />
              <path d="M9 12l2 2 4-4" />
            </svg>
          </span>
          <span className="text-slate-200">CodeGuard AI</span>
          <span className="ml-auto rounded-full bg-indigo-500/15 px-2 py-0.5 text-[11px] text-indigo-300">
            AI reviewer
          </span>
        </li>

        {pr.reviewers.map((r) => {
          const style = REVIEWER_STYLE[r.state];
          return (
            <li key={r.login} className="flex items-center gap-2.5">
              <span className="flex h-7 w-7 items-center justify-center rounded-full bg-white/10 text-xs font-semibold uppercase text-slate-200">
                {r.login[0]}
              </span>
              <span className="min-w-0 truncate text-slate-200">{r.login}</span>
              <span className={`ml-auto shrink-0 rounded-full px-2 py-0.5 text-[11px] ${style.cls}`}>
                {style.label}
              </span>
            </li>
          );
        })}

        {pr.reviewers.length === 0 && (
          <li className="text-xs text-slate-500">No human reviewers yet.</li>
        )}
      </ul>
    </SideCard>
  );
}

export function LabelsCard({ pr }: { pr: PrDetails }) {
  return (
    <SideCard title="Labels">
      {pr.labels.length === 0 ? (
        <p className="text-xs text-slate-500">No labels.</p>
      ) : (
        <div className="flex flex-wrap gap-2">
          {pr.labels.map((l) => {
            const valid = /^[0-9a-fA-F]{6}$/.test(l.color);
            return (
              <span
                key={l.name}
                className="rounded-full border px-2.5 py-0.5 text-xs"
                style={
                  valid
                    ? {
                        color: `#${l.color}`,
                        borderColor: `#${l.color}66`,
                        background: `#${l.color}1f`,
                      }
                    : undefined
                }
              >
                {l.name}
              </span>
            );
          })}
        </div>
      )}
    </SideCard>
  );
}

export function MilestoneCard({ pr }: { pr: PrDetails }) {
  if (!pr.milestone) return null;
  const { title, closed, total } = pr.milestone;
  const percent = total > 0 ? Math.round((closed / total) * 100) : 0;

  return (
    <SideCard title="Milestone">
      <div className="flex items-center justify-between text-sm">
        <span className="text-slate-200">{title}</span>
        <span className="text-xs text-slate-500">
          {closed}/{total}
        </span>
      </div>
      <div className="mt-2 h-1.5 rounded-full bg-white/10">
        <div className="h-1.5 rounded-full bg-emerald-400" style={{ width: `${percent}%` }} />
      </div>
    </SideCard>
  );
}