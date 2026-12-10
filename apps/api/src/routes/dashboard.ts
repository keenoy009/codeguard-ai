import { Router } from "express";
import { prisma } from "../prisma";
import { requireAuth, AuthRequest } from "../middleware/requireAuth";

const router = Router();

router.get("/", requireAuth, async (req: AuthRequest, res) => {
  // Prisma ignores a filter whose value is undefined, which would return
  // everyone's data, so we refuse to continue without a user id.
  if (!req.userId) {
    return res.status(401).json({
      success: false,
      error: { code: "UNAUTHORIZED", message: "Not logged in" },
    });
  }

  const owned = { pullRequest: { repository: { userId: req.userId } } };

  try {
    const [completed, recent] = await Promise.all([
      prisma.review.findMany({
        where: { ...owned, status: "completed" },
        orderBy: { createdAt: "desc" },
        take: 500,
        select: {
          score: true,
          createdAt: true,
          pullRequest: {
            select: { number: true, repository: { select: { fullName: true } } },
          },
          findings: { where: { dismissed: false }, select: { severity: true, category: true } },
        },
      }),
      prisma.review.findMany({
        where: owned,
        orderBy: { createdAt: "desc" },
        take: 5,
        include: {
          pullRequest: { include: { repository: true } },
          findings: { where: { dismissed: false }, select: { severity: true } },
        },
      }),
    ]);

    const scores = completed
      .map((r) => r.score)
      .filter((s): s is number => s !== null);

    const averageScore =
      scores.length > 0
        ? Math.round(scores.reduce((sum, s) => sum + s, 0) / scores.length)
        : null;

    const allFindings = completed.flatMap((r) => r.findings);

    const categories = { security: 0, bug: 0, performance: 0, quality: 0, maintainability: 0 };
    for (const f of allFindings) categories[f.category] += 1;

    // Last 10 scored reviews, oldest first, for the trend chart
    const trend = completed
      .filter((r) => r.score !== null)
      .slice(0, 10)
      .reverse()
      .map((r) => ({
        label: `#${r.pullRequest.number}`,
        score: r.score as number,
        createdAt: r.createdAt,
      }));

    const byRepo = new Map<string, { total: number; count: number }>();
    for (const r of completed) {
      if (r.score === null) continue;
      const name = r.pullRequest.repository.fullName;
      const entry = byRepo.get(name) ?? { total: 0, count: 0 };
      entry.total += r.score;
      entry.count += 1;
      byRepo.set(name, entry);
    }

    const repositories = Array.from(byRepo, ([repository, v]) => ({
      repository,
      averageScore: Math.round(v.total / v.count),
      reviews: v.count,
    }))
      .sort((a, b) => b.reviews - a.reviews || a.repository.localeCompare(b.repository))
      .slice(0, 6);

    res.json({
      success: true,
      totals: {
        reviews: completed.length,
        averageScore,
        issues: allFindings.length,
        critical: allFindings.filter((f) => f.severity === "critical").length,
      },
      categories,
      trend,
      repositories,
      recent: recent.map((r) => ({
        id: r.id,
        status: r.status,
        score: r.score,
        createdAt: r.createdAt,
        completedAt: r.completedAt,
        repository: r.pullRequest.repository.fullName,
        prNumber: r.pullRequest.number,
        prTitle: r.pullRequest.title,
        counts: {
          critical: r.findings.filter((f) => f.severity === "critical").length,
          warning: r.findings.filter((f) => f.severity === "warning").length,
          suggestion: r.findings.filter((f) => f.severity === "suggestion").length,
          optimization: r.findings.filter((f) => f.severity === "optimization").length,
        },
      })),
    });
  } catch (err) {
    console.error("Failed to load dashboard:", err);
    res.status(500).json({
      success: false,
      error: { code: "INTERNAL_ERROR", message: "Could not load the dashboard" },
    });
  }
});

export default router;