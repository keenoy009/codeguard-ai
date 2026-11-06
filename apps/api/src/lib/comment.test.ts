import { describe, expect, it } from "vitest";
import { formatReviewComment } from "./comment";

describe("formatReviewComment", () => {
  it("lists findings, worst first, and includes the marker", () => {
    const body = formatReviewComment(
      {
        score: 70,
        summary: "ok",
        findings: [
          { severity: "suggestion", title: "Rename", file: "a.ts", line: 3 },
          { severity: "critical", title: "SQL injection", file: "b.ts", line: null },
        ],
      },
      "https://app.example/reviews/1"
    );
    expect(body).toContain("<!-- codeguard-ai-review -->");
    expect(body.indexOf("SQL injection")).toBeLessThan(body.indexOf("Rename"));
    expect(body).toContain("https://app.example/reviews/1");
  });

  it("neutralises mentions and html from AI text", () => {
    const body = formatReviewComment(
      {
        score: 50,
        summary: "ping @everyone <img src=x>",
        findings: [{ severity: "warning", title: "@admin `x`", file: "f.ts" }],
      },
      null
    );
    expect(body).not.toContain("@everyone");
    expect(body).not.toContain("<img");
    expect(body).not.toContain("@admin");
  });

  it("caps the list", () => {
    const findings = Array.from({ length: 15 }, (_, i) => ({
      severity: "warning" as const,
      title: `t${i}`,
      file: "f",
    }));
    expect(formatReviewComment({ score: 1, summary: "s", findings }, null)).toContain("5 more");
  });
});
