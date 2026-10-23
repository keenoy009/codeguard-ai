export type ReviewStatus = "queued" | "processing" | "completed" | "failed";
export type Severity = "critical" | "warning" | "suggestion" | "optimization";
export type FindingCategory =
  | "security"
  | "bug"
  | "performance"
  | "quality"
  | "maintainability";

export interface ReviewListItem {
  id: string;
  status: ReviewStatus;
  score: number | null;
  createdAt: string;
  completedAt: string | null;
  repository: string;
  prNumber: number;
  prTitle: string;
  counts: Record<Severity, number>;
}

export interface Finding {
  id: string;
  reviewId: string;
  severity: Severity;
  category: FindingCategory;
  title: string;
  file: string;
  line: number | null;
  description: string;
  recommendation: string;
  suggestedFix: string | null;
}

export interface ReviewDetail {
  id: string;
  status: ReviewStatus;
  score: number | null;
  summary: string | null;
  errorMessage: string | null;
  categoryScores: {
    security: number | null;
    quality: number | null;
    performance: number | null;
    maintainability: number | null;
  };
  createdAt: string;
  completedAt: string | null;
  repository: { owner: string; name: string; fullName: string };
  pullRequest: { number: number; title: string; author: string };
  findings: Finding[];
}