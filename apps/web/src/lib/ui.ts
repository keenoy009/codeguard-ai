import { FindingCategory, Severity } from "./types";

export const SEVERITY_ORDER: Severity[] = ["critical", "warning", "suggestion", "optimization"];

export const SEVERITY_STYLE: Record<
  Severity,
  { badge: string; border: string; dot: string; label: string }
> = {
  critical: {
    badge: "bg-red-500/15 text-red-300",
    border: "border-l-red-500",
    dot: "bg-red-400",
    label: "Critical",
  },
  warning: {
    badge: "bg-amber-500/15 text-amber-300",
    border: "border-l-amber-400",
    dot: "bg-amber-400",
    label: "Warning",
  },
  suggestion: {
    badge: "bg-sky-500/15 text-sky-300",
    border: "border-l-sky-400",
    dot: "bg-sky-400",
    label: "Suggestion",
  },
  optimization: {
    badge: "bg-emerald-500/15 text-emerald-300",
    border: "border-l-emerald-400",
    dot: "bg-emerald-400",
    label: "Optimization",
  },
};

export const SEVERITY_CARDS: { key: Severity; label: string; tone: string }[] = [
  { key: "critical", label: "Critical", tone: "border-red-500/30 bg-red-500/10 text-red-300" },
  { key: "warning", label: "Warnings", tone: "border-amber-400/30 bg-amber-400/10 text-amber-300" },
  { key: "suggestion", label: "Suggestions", tone: "border-sky-400/30 bg-sky-400/10 text-sky-300" },
  {
    key: "optimization",
    label: "Optimizations",
    tone: "border-emerald-400/30 bg-emerald-400/10 text-emerald-300",
  },
];

export const CATEGORY_LABELS: Record<FindingCategory, string> = {
  security: "Security",
  bug: "Bugs",
  performance: "Performance",
  quality: "Code quality",
  maintainability: "Maintainability",
};

export const CATEGORY_COLORS: Record<FindingCategory, string> = {
  security: "#f87171",
  bug: "#fb923c",
  performance: "#fbbf24",
  quality: "#38bdf8",
  maintainability: "#a78bfa",
};

export function barTone(score: number): string {
  if (score >= 80) return "bg-emerald-400";
  if (score >= 60) return "bg-amber-400";
  return "bg-red-400";
}