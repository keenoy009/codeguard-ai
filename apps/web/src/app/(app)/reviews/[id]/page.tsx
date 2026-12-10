"use client";

import { useCallback, useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { toast } from "@/lib/toast";
import { Icon } from "@/components/Icon";
import Link from "next/link";
import { useParams } from "next/navigation";
import { apiFetch, ApiError } from "@/lib/api";
import { Finding, FindingCategory, ReviewDetail, Severity } from "@/lib/types";
import { PrFile } from "@/lib/diff";
import { formatDuration, scoreTone, timeAgo } from "@/lib/format";
import DiffViewer, { type DiffFocus } from "@/components/DiffViewer";

const SEVERITY_STYLE: Record<Severity, { badge: string; border: string; label: string }> = {
  critical: { badge: "bg-red-500/15 text-red-300", border: "border-l-red-500", label: "Critical" },
  warning: { badge: "bg-amber-500/15 text-amber-300", border: "border-l-amber-400", label: "Warning" },
  suggestion: { badge: "bg-sky-500/15 text-sky-300", border: "border-l-sky-400", label: "Suggestion" },
  optimization: { badge: "bg-emerald-500/15 text-emerald-300", border: "border-l-emerald-400", label: "Optimization" },
};

const SEVERITY_CARDS: { key: Severity; label: string; tone: string }[] = [
  { key: "critical", label: "Critical", tone: "border-red-500/30 bg-red-500/10 text-red-300" },
  { key: "warning", label: "Warnings", tone: "border-amber-400/30 bg-amber-400/10 text-amber-300" },
  { key: "suggestion", label: "Suggestions", tone: "border-sky-400/30 bg-sky-400/10 text-sky-300" },
  { key: "optimization", label: "Optimizations", tone: "border-emerald-400/30 bg-emerald-400/10 text-emerald-300" },
];

const CATEGORY_LABELS: Record<FindingCategory, string> = {
  security: "Security",
  bug: "Bugs",
  performance: "Performance",
  quality: "Code quality",
  maintainability: "Maintainability",
};

const CATEGORY_COLORS: Record<FindingCategory, string> = {
  security: "#f87171",
  bug: "#fb923c",
  performance: "#fbbf24",
  quality: "#38bdf8",
  maintainability: "#a78bfa",
};

function barTone(score: number): string {
  if (score >= 80) return "bg-emerald-400";
  if (score >= 60) return "bg-amber-400";
  return "bg-red-400";
}

function Card({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <section className="rounded-xl border border-white/10 bg-white/[0.03] p-5">
      <h2 className="mb-4 text-sm font-semibold text-slate-200">{title}</h2>
      {children}
    </section>
  );
}

function ScoreRing({ score }: { score: number }) {
  const r = 52;
  const c = 2 * Math.PI * r;

  return (
    <div className="relative h-36 w-36 shrink-0">
      <svg viewBox="0 0 120 120" className="h-full w-full -rotate-90">
        <circle cx="60" cy="60" r={r} fill="none" stroke="currentColor" strokeWidth="10" className="text-white/10" />
        <circle
          cx="60"
          cy="60"
          r={r}
          fill="none"
          stroke="currentColor"
          strokeWidth="10"
          strokeLinecap="round"
          strokeDasharray={c}
          strokeDashoffset={c * (1 - score / 100)}
          className={scoreTone(score)}
        />
      </svg>
      <div className="absolute inset-0 flex flex-col items-center justify-center">
        <span className="text-4xl font-semibold text-white">{score}</span>
        <span className="text-xs text-slate-500">/100</span>
      </div>
    </div>
  );
}

function CategoryDonut({ findings }: { findings: Finding[] }) {
  const total = findings.length;
  if (total === 0) {
    return <p className="text-sm text-slate-500">No findings to break down.</p>;
  }

  const counts = (Object.keys(CATEGORY_LABELS) as FindingCategory[])
    .map((cat) => ({ cat, count: findings.filter((f) => f.category === cat).length }))
    .filter((item) => item.count > 0);

  const r = 40;
  const c = 2 * Math.PI * r;
  const segments = counts.map((item, i) => ({
    ...item,
    start: counts.slice(0, i).reduce((sum, x) => sum + x.count, 0),
  }));

  return (
    <div className="flex items-center gap-4">
      <div className="relative h-24 w-24 shrink-0">
        <svg viewBox="0 0 100 100" className="h-full w-full -rotate-90">
          <circle cx="50" cy="50" r={r} fill="none" stroke="currentColor" strokeWidth="12" className="text-white/5" />
          {segments.map((s) => {
            const len = (s.count / total) * c;
            return (
              <circle
                key={s.cat}
                cx="50"
                cy="50"
                r={r}
                fill="none"
                stroke={CATEGORY_COLORS[s.cat]}
                strokeWidth="12"
                strokeDasharray={`${len} ${c - len}`}
                strokeDashoffset={-(s.start / total) * c}
              />
            );
          })}
        </svg>
        <div className="absolute inset-0 flex flex-col items-center justify-center">
          <span className="text-xl font-semibold leading-none text-white">{total}</span>
          <span className="mt-0.5 text-[10px] text-slate-500">findings</span>
        </div>
      </div>
      <ul className="min-w-0 flex-1 space-y-2 text-xs">
        {counts.map(({ cat, count }) => (
          <li key={cat} className="flex items-center gap-2">
            <span className="h-2.5 w-2.5 shrink-0 rounded-full" style={{ background: CATEGORY_COLORS[cat] }} />
            <span className="min-w-0 truncate text-slate-300">{CATEGORY_LABELS[cat]}</span>
            <span className="ml-auto shrink-0 text-slate-500">{count}</span>
          </li>
        ))}
      </ul>
    </div>
  );
}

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

function FindingCard({
  finding,
  dismissed,
  onToggleDismiss,
  onView,
}: {
  finding: Finding;
  dismissed: boolean;
  onToggleDismiss: () => void;
  onView?: () => void;
}) {
  const sev = SEVERITY_STYLE[finding.severity];

  return (
    <article
      className={`rounded-xl border border-white/10 border-l-4 bg-white/[0.03] p-5 ${sev.border} ${
        dismissed ? "opacity-50" : ""
      }`}
    >
      <div className="flex flex-wrap items-center gap-2 text-xs">
        <span className={`rounded-md px-2 py-0.5 font-medium ${sev.badge}`}>{sev.label}</span>
        <span className="rounded-md bg-white/5 px-2 py-0.5 text-slate-300">
          {CATEGORY_LABELS[finding.category]}
        </span>
        <span className="font-mono text-slate-500">
          {finding.file}
          {finding.line !== null && `:${finding.line}`}
        </span>
        <div className="ml-auto flex items-center gap-1">
          {onView && (
            <button
              onClick={onView}
              className="rounded-md px-2 py-1 text-indigo-300 transition hover:bg-indigo-500/15"
            >
              View in diff
            </button>
          )}
          <button
            onClick={onToggleDismiss}
            className="rounded-md px-2 py-1 text-slate-500 transition hover:bg-white/10 hover:text-slate-200"
          >
            {dismissed ? "Restore" : "Dismiss"}
          </button>
        </div>
      </div>

      <h3 className="mt-3 text-base font-semibold text-slate-100">{finding.title}</h3>

      <p className="mt-2 text-sm leading-relaxed text-slate-300">{finding.description}</p>

      <div className="mt-4">
        <p className="text-xs font-semibold uppercase tracking-wide text-slate-500">
          Recommendation
        </p>
        <p className="mt-1 text-sm leading-relaxed text-slate-300">{finding.recommendation}</p>
      </div>

      {finding.suggestedFix && (
        <div className="mt-4">
          <div className="mb-1.5 flex items-center justify-between">
            <p className="text-xs font-semibold uppercase tracking-wide text-slate-500">
              Suggested fix
            </p>
            <CopyButton text={finding.suggestedFix} />
          </div>
          <pre className="overflow-x-auto rounded-lg border border-white/10 bg-black/40 p-3 font-mono text-xs leading-relaxed text-emerald-200">
            {finding.suggestedFix}
          </pre>
        </div>
      )}
    </article>
  );
}

const STAGES = ["Queued", "Reading the diff", "AI review", "Saving findings"];

// Live progress while a review runs. The server only reports queued/processing, so the
// stages inside "processing" advance on elapsed time (a typical review takes 20-60s).
function ReviewProgress({ status, createdAt }: { status: string; createdAt: string }) {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    const t = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(t);
  }, []);
  const elapsed = Math.max(0, Math.round((now - new Date(createdAt).getTime()) / 1000));
  const stage = status === "queued" ? 0 : elapsed < 8 ? 1 : elapsed < 45 ? 2 : 3;

  return (
    <div className="mt-6 overflow-hidden rounded-2xl border border-indigo-400/25 bg-gradient-to-br from-indigo-500/10 to-transparent p-5">
      <div className="flex items-center justify-between gap-4">
        <p className="flex items-center gap-2.5 text-sm font-medium text-indigo-100">
          <span className="h-4 w-4 animate-spin rounded-full border-2 border-indigo-300/30 border-t-indigo-200" />
          Reviewing this pull request
        </p>
        <span className="font-mono text-xs tabular-nums text-indigo-200/70">{formatDuration(elapsed)}</span>
      </div>
      <ol className="mt-5 grid grid-cols-4 gap-2">
        {STAGES.map((label, i) => (
          <li key={label}>
            <div className="h-1 overflow-hidden rounded-full bg-white/10">
              <div
                className={`h-full rounded-full bg-gradient-to-r from-indigo-400 to-violet-400 transition-all duration-700 ${
                  i < stage ? "w-full" : i === stage ? "w-1/2 animate-pulse" : "w-0"
                }`}
              />
            </div>
            <p className={`mt-2 text-[11px] ${i <= stage ? "text-indigo-100" : "text-slate-500"}`}>{label}</p>
          </li>
        ))}
      </ol>
      <p className="mt-4 text-xs text-slate-400">This page updates on its own when the review is done.</p>
    </div>
  );
}

export default function ReviewPage() {
  const params = useParams<{ id: string }>();
  const id = params.id;

  const [review, setReview] = useState<ReviewDetail | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [dismissed, setDismissed] = useState<Set<string>>(new Set());
  const [showDismissed, setShowDismissed] = useState(false);
  const [files, setFiles] = useState<PrFile[] | null>(null);
  const [filesError, setFilesError] = useState<string | null>(null);
  const [focus, setFocus] = useState<DiffFocus | null>(null);

  const load = useCallback(async () => {
    try {
      const data = await apiFetch<{ review: ReviewDetail }>(`/api/reviews/${id}`);
      setReview(data.review);
      setDismissed(new Set(data.review.findings.filter((f) => f.dismissed).map((f) => f.id)));
      setError(null);
    } catch (err) {
      setError(
        err instanceof ApiError && err.code === "REVIEW_NOT_FOUND"
          ? "This review could not be found."
          : err instanceof ApiError
            ? err.message
            : "Could not load this review"
      );
    }
  }, [id]);

  useEffect(() => {
    load();
  }, [load]);

  const pending = review?.status === "queued" || review?.status === "processing";

  useEffect(() => {
    if (!pending) return;
    const timer = setInterval(load, 3000);
    return () => clearInterval(timer);
  }, [pending, load]);

  const reviewStatus = review?.status;
  const repoOwner = review?.repository.owner;
  const repoName = review?.repository.name;
  const prNumber = review?.pullRequest.number;

  useEffect(() => {
    if (reviewStatus !== "completed" || !repoOwner || !repoName || prNumber === undefined) return;

    let cancelled = false;
    apiFetch<{ files: PrFile[] }>(
      `/api/repositories/${repoOwner}/${repoName}/pulls/${prNumber}/files`
    )
      .then((data) => {
        if (!cancelled) setFiles(data.files);
      })
      .catch((err) => {
        if (cancelled) return;
        setFilesError(
          err instanceof ApiError && err.code === "GITHUB_RECONNECT_REQUIRED"
            ? "Reconnect GitHub to see the code changes."
            : "Could not load the code changes."
        );
      });

    return () => {
      cancelled = true;
    };
  }, [reviewStatus, repoOwner, repoName, prNumber]);

  const router = useRouter();
  const [retrying, setRetrying] = useState(false);
  const [rerunning, setRerunning] = useState(false);

  // A fresh review of the same pull request; the old one stays in the history
  async function rerun() {
    setRerunning(true);
    try {
      const data = await apiFetch<{ reviewId: string }>(`/api/reviews/${id}/rerun`, { method: "POST" });
      toast.success("New review started", "It usually takes under a minute.");
      router.push(`/reviews/${data.reviewId}`);
    } catch (err) {
      toast.error("Could not start a new review", err instanceof ApiError ? err.message : undefined);
      setRerunning(false);
    }
  }

  // The whole review as Markdown, ready to paste into a PR comment, issue or chat
  async function copyReport() {
    if (!review) return;
    const lines = [
      `## CodeGuard AI review: ${review.repository.fullName} #${review.pullRequest.number}`,
      "",
      `**${review.pullRequest.title}**`,
      "",
      review.score !== null ? `**Score:** ${review.score}/100` : "",
      review.summary ? `\n${review.summary}\n` : "",
      ...review.findings
        .filter((f) => !dismissed.has(f.id))
        .map(
          (f) =>
            `- **[${f.severity}]** ${f.title} (\`${f.file}${f.line ? `:${f.line}` : ""}\`)\n  ${f.description}\n  _Fix:_ ${f.recommendation}`
        ),
    ].filter((l) => l !== "");
    try {
      await navigator.clipboard.writeText(lines.join("\n"));
      toast.success("Report copied", "Markdown is on your clipboard.");
    } catch {
      toast.error("Could not copy", "Your browser blocked clipboard access.");
    }
  }

  async function retry() {
    setRetrying(true);
    try {
      await apiFetch(`/api/reviews/${id}/retry`, { method: "POST" });
      await load();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : "Could not retry the review");
    } finally {
      setRetrying(false);
    }
  }

  // Saved on the server; the UI updates immediately and rolls back if saving fails
  function toggleDismiss(findingId: string) {
    const nowDismissed = !dismissed.has(findingId);
    const apply = (value: boolean) =>
      setDismissed((prev) => {
        const next = new Set(prev);
        if (value) next.add(findingId);
        else next.delete(findingId);
        return next;
      });

    apply(nowDismissed);
    apiFetch(`/api/reviews/${id}/findings/${findingId}`, {
      method: "PATCH",
      body: JSON.stringify({ dismissed: nowDismissed }),
    }).catch(() => apply(!nowDismissed));
  }

  function viewInDiff(f: Finding) {
    setFocus({ file: f.file, line: f.line, key: Date.now() });
    document
      .getElementById("diff-viewer")
      ?.scrollIntoView({ behavior: "smooth", block: "start" });
  }

  if (error) {
    return (
      <div className="mx-auto max-w-5xl">
        <Link href="/reviews" className="text-xs text-slate-500 hover:text-slate-300">
          &larr; All reviews
        </Link>
        <p className="mt-4 rounded-lg border border-red-500/30 bg-red-500/10 px-4 py-3 text-sm text-red-300">
          {error}
        </p>
      </div>
    );
  }

  if (!review) {
    return (
      <div className="mx-auto max-w-5xl">
        <div className="skeleton h-4 w-24" />
        <div className="skeleton mt-4 h-7 w-2/3" />
        <div className="skeleton mt-3 h-4 w-1/3" />
        <div className="mt-6 grid gap-4 md:grid-cols-2 xl:grid-cols-4">
          {[0, 1, 2, 3].map((i) => (
            <div key={i} className="skeleton h-44 rounded-2xl" />
          ))}
        </div>
      </div>
    );
  }

  const { pullRequest: pr, repository, findings } = review;
  const counts = SEVERITY_CARDS.map((s) => ({
    ...s,
    count: findings.filter((f) => f.severity === s.key).length,
  }));
  const visibleFindings = findings.filter((f) => showDismissed || !dismissed.has(f.id));
  const reviewSeconds =
    review.completedAt !== null
      ? Math.max(
          1,
          Math.round(
            (new Date(review.completedAt).getTime() - new Date(review.createdAt).getTime()) / 1000
          )
        )
      : null;

  const categoryRows = [
    { label: "Security", value: review.categoryScores.security },
    { label: "Code quality", value: review.categoryScores.quality },
    { label: "Performance", value: review.categoryScores.performance },
    { label: "Maintainability", value: review.categoryScores.maintainability },
  ];

  return (
    <div className="mx-auto max-w-5xl">
      <Link href="/reviews" className="text-xs text-slate-500 hover:text-slate-300">
        &larr; All reviews
      </Link>

      <div className="mt-3 flex flex-wrap items-start justify-between gap-4">
        <div className="min-w-0">
          <h1 className="text-xl font-semibold text-white">
            <span className="text-slate-500">#{pr.number}</span> {pr.title}
          </h1>
          <p className="mt-1 text-sm text-slate-400">
            {pr.author} · {repository.fullName} · {timeAgo(review.createdAt)}
            {reviewSeconds !== null && ` · reviewed in ${formatDuration(reviewSeconds)}`}
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          {review.status === "completed" && (
            <>
              <button
                onClick={copyReport}
                className="flex items-center gap-2 rounded-lg border border-white/10 px-3 py-2 text-sm text-slate-200 transition hover:bg-white/5"
              >
                <Icon name="download" size={14} /> Copy report
              </button>
              <button
                onClick={rerun}
                disabled={rerunning}
                className="flex items-center gap-2 rounded-lg border border-white/10 px-3 py-2 text-sm text-slate-200 transition hover:bg-white/5 disabled:opacity-60"
              >
                <Icon name="refresh" size={14} className={rerunning ? "animate-spin" : ""} />
                {rerunning ? "Starting..." : "Re-run review"}
              </button>
            </>
          )}
          <a
            href={`https://github.com/${repository.fullName}/pull/${pr.number}`}
            target="_blank"
            rel="noopener noreferrer"
            className="flex items-center gap-2 rounded-lg bg-white px-3 py-2 text-sm font-medium text-slate-900 transition hover:bg-slate-200"
          >
            View on GitHub <Icon name="external" size={14} />
          </a>
        </div>
      </div>

      {pending && (
        <ReviewProgress status={review.status} createdAt={review.createdAt} />
      )}

      {review.status === "failed" && (
        <div className="mt-6 rounded-xl border border-red-500/30 bg-red-500/10 p-5 text-sm text-red-300">
          <p>This review failed{review.errorMessage ? `: ${review.errorMessage}` : "."}</p>
          <button
            onClick={retry}
            disabled={retrying}
            className="mt-3 rounded-lg bg-red-500/20 px-4 py-2 text-xs font-medium text-red-100 transition hover:bg-red-500/30 disabled:opacity-60"
          >
            {retrying ? "Retrying..." : "Retry review"}
          </button>
        </div>
      )}

      {review.status === "completed" && review.score !== null && (
        <>
          <div className="mt-6 grid gap-4 md:grid-cols-2 xl:grid-cols-4">
            <Card title="AI review score">
              <div className="flex items-center justify-center">
                <ScoreRing score={review.score} />
              </div>
            </Card>

            <Card title="Findings">
              <div className="grid grid-cols-2 gap-2">
                {counts.map((c) => (
                  <div key={c.key} className={`rounded-lg border p-3 text-center ${c.tone}`}>
                    <div className="text-2xl font-semibold">{c.count}</div>
                    <div className="text-[11px]">{c.label}</div>
                  </div>
                ))}
              </div>
            </Card>

            <Card title="Category scores">
              <ul className="space-y-3">
                {categoryRows.map((row) => (
                  <li key={row.label}>
                    <div className="mb-1 flex justify-between text-xs">
                      <span className="text-slate-300">{row.label}</span>
                      <span className="text-slate-500">{row.value ?? "-"}</span>
                    </div>
                    <div className="h-1.5 rounded-full bg-white/10">
                      <div
                        className={`h-1.5 rounded-full ${barTone(row.value ?? 0)}`}
                        style={{ width: `${row.value ?? 0}%` }}
                      />
                    </div>
                  </li>
                ))}
              </ul>
            </Card>

            <Card title="Findings by category">
              <CategoryDonut findings={findings} />
            </Card>
          </div>

          {review.summary && (
            <div className="mt-4 rounded-xl border border-white/10 bg-white/[0.03] p-5">
              <h2 className="text-sm font-semibold text-slate-200">AI summary</h2>
              <p className="mt-2 text-sm leading-relaxed text-slate-300">{review.summary}</p>
              <p className="mt-3 text-xs text-slate-500">
                AI-generated suggestions can be wrong or incomplete. Verify them before acting.
              </p>
            </div>
          )}

         <section id="diff-viewer" className="mt-4 scroll-mt-4">
  <h2 className="mb-3 text-sm font-semibold text-slate-200">
    Code changes
  </h2>

  {filesError && (
    <p className="rounded-xl border border-amber-400/30 bg-amber-400/10 p-4 text-sm text-amber-200">
      {filesError}
    </p>
  )}

  {!files && !filesError && (
    <p className="text-sm text-slate-500">
      Loading code changes...
    </p>
  )}

  {files && files.length === 0 && (
    <p className="rounded-xl border border-dashed border-white/10 p-6 text-center text-sm text-slate-500">
      This pull request has no changed files.
    </p>
  )}

  {files && files.length > 0 && (
    <div className="space-y-6">
      {files.map((file) => (
        <div
          key={file.filename}
          className="overflow-hidden rounded-xl border border-white/10"
        >
          <div className="border-b border-white/10 bg-white/5 px-4 py-3">
            <h3 className="text-sm font-medium text-slate-200">
              {file.filename}
            </h3>
          </div>

          <DiffViewer
            file={file}
            findings={findings.filter(
              (finding) => finding.file === file.filename
            )}
            mode="split"
            activeLine={null}
            focusKey={0}
            onSelectFinding={(id) => {
              document.getElementById(`finding-${id}`)?.scrollIntoView({
                behavior: "smooth",
                block: "center",
              });
            }}
          />
        </div>
      ))}
    </div>
  )}
</section>

          <div className="mt-8 flex items-center justify-between">
            <h2 className="text-base font-semibold text-white">
              AI comments{" "}
              <span className="ml-1 rounded-full bg-white/10 px-2 py-0.5 text-xs text-slate-300">
                {findings.length}
              </span>
            </h2>
            {dismissed.size > 0 && (
              <button
                onClick={() => setShowDismissed((v) => !v)}
                className="text-xs text-slate-400 hover:text-slate-200"
              >
                {showDismissed ? "Hide" : "Show"} dismissed ({dismissed.size})
              </button>
            )}
          </div>

          {findings.length === 0 ? (
            <p className="mt-4 rounded-xl border border-dashed border-white/10 p-8 text-center text-sm text-slate-400">
              No issues found in this pull request.
            </p>
          ) : (
            <div className="mt-4 space-y-4">
              {visibleFindings.map((f) => (
                <FindingCard
                  key={f.id}
                  finding={f}
                  dismissed={dismissed.has(f.id)}
                  onToggleDismiss={() => toggleDismiss(f.id)}
                  onView={
                    files?.some((x) => x.filename === f.file) ? () => viewInDiff(f) : undefined
                  }
                />
              ))}
            </div>
          )}
        </>
      )}
    </div>
  );
}