import { COMMENT_MARKER } from "../github";

type Finding = {
  severity: "critical" | "warning" | "suggestion" | "optimization";
  title: string;
  file: string;
  line?: number | null;
};

const ICON = { critical: "🔴", warning: "🟠", suggestion: "🔵", optimization: "🟢" } as const;
const ORDER = ["critical", "warning", "suggestion", "optimization"] as const;
const MAX_LISTED = 10;

// Text that came from the AI or the PR is escaped so it cannot inject markdown or mentions
function esc(text: string): string {
  return text.replace(/[`<>@|\r\n]/g, " ").trim().slice(0, 200);
}

export function formatReviewComment(
  review: { score: number; summary: string; findings: Finding[] },
  reviewUrl: string | null
): string {
  const sorted = [...review.findings].sort(
    (a, b) => ORDER.indexOf(a.severity) - ORDER.indexOf(b.severity)
  );
  const lines = [
    COMMENT_MARKER,
    `## CodeGuard AI review: ${review.score}/100`,
    "",
    esc(review.summary) || "No summary.",
    "",
  ];

  if (sorted.length === 0) {
    lines.push("No issues found.");
  } else {
    for (const f of sorted.slice(0, MAX_LISTED)) {
      const where = f.line ? `${esc(f.file)}:${f.line}` : esc(f.file);
      lines.push(`- ${ICON[f.severity]} **${esc(f.title)}** (\`${where}\`)`);
    }
    if (sorted.length > MAX_LISTED) lines.push(`- ...and ${sorted.length - MAX_LISTED} more`);
  }

  lines.push("");
  if (reviewUrl) lines.push(`[Open the full review](${reviewUrl})`);
  lines.push("_AI findings are suggestions, not guarantees. Please verify them._");
  return lines.join("\n");
}
