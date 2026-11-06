import { ReviewStatus, Severity } from "./types";

export interface GroupReview {
  id: string;
  status: ReviewStatus;
  score: number | null;
  createdAt: string;
  completedAt: string | null;
  counts: Record<Severity, number>;
}

export interface GroupPull {
  id: string;
  number: number;
  title: string;
  author: string;
  updatedAt: string;
  reviews: GroupReview[]; // newest first
}

export interface RepoGroup {
  id: string;
  fullName: string;
  owner: string;
  name: string;
  webhookEnabled: boolean;
  pullRequests: GroupPull[];
}

export interface RepoStats {
  pullRequests: number;
  reviews: number;
  completed: number;
  averageScore: number | null;
  issues: number;
  critical: number;
  lastReviewAt: string | null;
  scores: number[]; // oldest to newest
  pending: boolean;
}

export function repoStats(repo: RepoGroup): RepoStats {
  const all = repo.pullRequests.flatMap((p) => p.reviews);
  const completed = all.filter((r) => r.status === "completed");
  const scored = completed
    .filter((r) => r.score !== null)
    .sort((a, b) => new Date(a.createdAt).getTime() - new Date(b.createdAt).getTime());

  let issues = 0;
  let critical = 0;
  for (const r of completed) {
    issues += r.counts.critical + r.counts.warning + r.counts.suggestion + r.counts.optimization;
    critical += r.counts.critical;
  }

  return {
    pullRequests: repo.pullRequests.length,
    reviews: all.length,
    completed: completed.length,
    averageScore:
      scored.length > 0
        ? Math.round(scored.reduce((sum, r) => sum + (r.score as number), 0) / scored.length)
        : null,
    issues,
    critical,
    lastReviewAt: all.reduce<string | null>(
      (latest, r) => (!latest || r.createdAt > latest ? r.createdAt : latest),
      null
    ),
    scores: scored.map((r) => r.score as number).slice(-12),
    pending: all.some((r) => r.status === "queued" || r.status === "processing"),
  };
}

const LANGUAGE_COLORS: Record<string, string> = {
  JavaScript: "#f1e05a",
  TypeScript: "#3178c6",
  Python: "#3572a5",
  Java: "#b07219",
  "C++": "#f34b7d",
  C: "#9ca3af",
  "C#": "#178600",
  Go: "#00add8",
  Rust: "#dea584",
  HTML: "#e34c26",
  CSS: "#a78bfa",
  PHP: "#8892bf",
  Ruby: "#cc342d",
  Shell: "#89e051",
};

export function languageColor(language: string | null): string {
  return (language && LANGUAGE_COLORS[language]) || "#818cf8";
}