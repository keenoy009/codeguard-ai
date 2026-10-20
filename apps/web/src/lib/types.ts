export type ReviewStatus = "queued" | "processing" | "completed" | "failed";
export type Severity = "critical" | "warning" | "suggestion" | "optimization";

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