"use client";

import { useEffect, useRef, useState } from "react";
import { Finding } from "@/lib/types";
import { CATEGORY_LABELS, SEVERITY_STYLE } from "@/lib/ui";

function CopyButton({ text }: { text: string }) {
  const [copied, setCopied] = useState(false);

  async function copy() {
    try {
      await navigator.clipboard.writeText(text);
      setCopied(true);
      setTimeout(() => setCopied(false), 1500);
    } catch {
      // Clipboard can be blocked by the browser; nothing else to do
    }
  }

  return (
    <button
      onClick={copy}
      className="rounded-md border border-white/10 px-2 py-1 text-xs text-slate-300 transition hover:bg-white/10"
    >
      {copied ? "Copied" : "Copy"}
    </button>
  );
}

interface ItemProps {
  finding: Finding;
  active: boolean;
  expanded: boolean;
  dismissed: boolean;
  showFile: boolean;
  onSelect: (id: string) => void;
  onToggleDismiss: (id: string) => void;
  onViewInDiff?: (f: Finding) => void;
}

function FindingItem({
  finding,
  active,
  expanded,
  dismissed,
  showFile,
  onSelect,
  onToggleDismiss,
  onViewInDiff,
}: ItemProps) {
  const sev = SEVERITY_STYLE[finding.severity];
  const [applied, setApplied] = useState(false);

  async function applyFix() {
    if (!finding.suggestedFix) return;
    try {
      await navigator.clipboard.writeText(finding.suggestedFix);
      setApplied(true);
      setTimeout(() => setApplied(false), 2500);
    } catch {
      // Clipboard can be blocked by the browser; nothing else to do
    }
  }

  const location = showFile
    ? `${finding.file}${finding.line !== null ? `:${finding.line}` : ""}`
    : finding.line !== null
      ? `Line ${finding.line}`
      : "General";

  return (
    <article
      data-finding={finding.id}
      onClick={() => onSelect(finding.id)}
      className={`cursor-pointer rounded-lg border border-l-4 p-4 transition ${sev.border} ${
        active
          ? "border-indigo-400/50 bg-indigo-500/10"
          : "border-white/10 bg-white/[0.03] hover:bg-white/[0.06]"
      } ${dismissed ? "opacity-50" : ""}`}
    >
      <div className="flex flex-wrap items-center gap-2 text-xs">
        <span className={`rounded-md px-2 py-0.5 font-medium ${sev.badge}`}>{sev.label}</span>
        <span className="break-all font-mono text-slate-500">{location}</span>
        {finding.suggestedFix && (
          <span className="ml-auto" onClick={(e) => e.stopPropagation()}>
            <CopyButton text={finding.suggestedFix} />
          </span>
        )}
      </div>

      <h3 className="mt-2 text-sm font-semibold text-slate-100">{finding.title}</h3>
      <p
        className={`mt-1 text-xs leading-relaxed text-slate-300 ${expanded ? "" : "line-clamp-2"}`}
      >
        {finding.description}
      </p>

      {expanded && (
        <>
          <div className="mt-3">
            <p className="text-[11px] font-semibold uppercase tracking-wide text-slate-500">
              Recommendation
            </p>
            <p className="mt-1 text-xs leading-relaxed text-slate-300">{finding.recommendation}</p>
          </div>

          {finding.suggestedFix && (
            <div className="mt-3">
              <pre className="overflow-x-auto rounded-lg border border-white/10 bg-black/40 p-3 font-mono text-xs leading-relaxed text-emerald-200">
                {finding.suggestedFix}
              </pre>
              <div className="mt-2 flex flex-wrap items-center gap-2">
                <button
                  onClick={(e) => {
                    e.stopPropagation();
                    applyFix();
                  }}
                  className="rounded-lg bg-indigo-500 px-3 py-1.5 text-xs font-semibold text-white transition hover:bg-indigo-400"
                >
                  {applied ? "Copied" : "Apply fix"}
                </button>
                <span className="text-[11px] text-slate-500">
                  {applied
                    ? "Paste it into your editor. CodeGuard never changes your repository."
                    : "Copies the change so you can apply it yourself."}
                </span>
              </div>
            </div>
          )}

          <div className="mt-3 flex flex-wrap items-center gap-2 text-[11px]">
            <span className="rounded-full bg-white/5 px-2 py-0.5 text-slate-300">
              {CATEGORY_LABELS[finding.category]}
            </span>
            {onViewInDiff && (
              <button
                onClick={(e) => {
                  e.stopPropagation();
                  onViewInDiff(finding);
                }}
                className="rounded-md px-2 py-1 text-indigo-300 transition hover:bg-indigo-500/15"
              >
                View in diff
              </button>
            )}
            <button
              onClick={(e) => {
                e.stopPropagation();
                onToggleDismiss(finding.id);
              }}
              className="ml-auto rounded-md px-2 py-1 text-slate-500 transition hover:bg-white/10 hover:text-slate-200"
            >
              {dismissed ? "Restore" : "Dismiss"}
            </button>
          </div>
        </>
      )}
    </article>
  );
}

interface Props {
  findings: Finding[];
  activeId: string | null;
  onSelect: (id: string) => void;
  dismissed: Set<string>;
  onToggleDismiss: (id: string) => void;
  expandAll?: boolean;
  showFile?: boolean;
  onViewInDiff?: (f: Finding) => void;
  canView?: (f: Finding) => boolean;
}

export default function AiCommentsPanel({
  findings,
  activeId,
  onSelect,
  dismissed,
  onToggleDismiss,
  expandAll = false,
  showFile = false,
  onViewInDiff,
  canView,
}: Props) {
  const [tab, setTab] = useState<"comments" | "fixes">("comments");
  const [showDismissed, setShowDismissed] = useState(false);
  const listRef = useRef<HTMLDivElement>(null);

  const visible = findings.filter((f) => showDismissed || !dismissed.has(f.id));
  const withFix = findings.filter((f) => f.suggestedFix);
  const dismissedCount = findings.filter((f) => dismissed.has(f.id)).length;

  // Bring the selected finding into view inside the panel
  useEffect(() => {
    const list = listRef.current;
    if (!activeId || !list) return;
    const el = list.querySelector<HTMLElement>(`[data-finding="${activeId}"]`);
    if (!el) return;
    const top =
      el.getBoundingClientRect().top - list.getBoundingClientRect().top + list.scrollTop;
    list.scrollTo({ top: Math.max(0, top - 12), behavior: "smooth" });
  }, [activeId]);

  return (
    <div className="flex h-full flex-col">
      {!expandAll && (
        <div className="flex items-center gap-4 border-b border-white/10 px-4 text-xs">
          {(
            [
              { key: "comments", label: "AI comments", count: findings.length },
              { key: "fixes", label: "Suggested fix", count: withFix.length },
            ] as const
          ).map((t) => (
            <button
              key={t.key}
              onClick={() => setTab(t.key)}
              className={`-mb-px border-b-2 py-3 transition ${
                tab === t.key
                  ? "border-indigo-400 text-white"
                  : "border-transparent text-slate-400 hover:text-slate-200"
              }`}
            >
              {t.label}
              <span className="ml-1.5 rounded-full bg-white/10 px-1.5 py-0.5 text-[10px] text-slate-300">
                {t.count}
              </span>
            </button>
          ))}
        </div>
      )}

      <div ref={listRef} className="flex-1 space-y-3 overflow-y-auto p-3">
        {tab === "comments" || expandAll ? (
          <>
            {findings.length === 0 && (
              <p className="p-4 text-center text-sm text-slate-500">
                No AI comments {expandAll ? "for this pull request." : "for this file."}
              </p>
            )}

            {visible.map((f) => (
              <FindingItem
                key={f.id}
                finding={f}
                active={f.id === activeId}
                expanded={expandAll || f.id === activeId}
                dismissed={dismissed.has(f.id)}
                showFile={showFile}
                onSelect={onSelect}
                onToggleDismiss={onToggleDismiss}
                onViewInDiff={onViewInDiff && (!canView || canView(f)) ? onViewInDiff : undefined}
              />
            ))}

            {dismissedCount > 0 && (
              <button
                onClick={() => setShowDismissed((v) => !v)}
                className="w-full py-1 text-xs text-slate-400 hover:text-slate-200"
              >
                {showDismissed ? "Hide" : "Show"} dismissed ({dismissedCount})
              </button>
            )}
          </>
        ) : (
          <>
            {withFix.length === 0 && (
              <p className="p-4 text-center text-sm text-slate-500">
                No suggested fixes for this file.
              </p>
            )}
            {withFix.map((f) => (
              <div key={f.id} className="rounded-lg border border-white/10 bg-white/[0.03] p-4">
                <div className="mb-2 flex items-center justify-between gap-2">
                  <p className="text-sm font-semibold text-slate-100">{f.title}</p>
                  <CopyButton text={f.suggestedFix as string} />
                </div>
                <pre className="overflow-x-auto rounded-lg border border-white/10 bg-black/40 p-3 font-mono text-xs leading-relaxed text-emerald-200">
                  {f.suggestedFix}
                </pre>
              </div>
            ))}
          </>
        )}
      </div>
    </div>
  );
}