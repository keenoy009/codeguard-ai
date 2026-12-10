import { Router, Response } from "express";
import { prisma } from "../prisma";
import { requireAuth, AuthRequest } from "../middleware/requireAuth";

const router = Router();

function requireUser(req: AuthRequest, res: Response): string | null {
  // Prisma ignores a filter whose value is undefined, which would return
  // everyone's data, so we refuse to continue without a user id.
  if (!req.userId) {
    res.status(401).json({
      success: false,
      error: { code: "UNAUTHORIZED", message: "Not logged in" },
    });
    return null;
  }
  return req.userId;
}

function fail(res: Response, label: string, err: unknown) {
  console.error(`Failed to load ${label}:`, err);
  res.status(500).json({
    success: false,
    error: { code: "INTERNAL_ERROR", message: `Could not load ${label}` },
  });
}

function average(values: number[]): number | null {
  return values.length > 0
    ? Math.round(values.reduce((sum, v) => sum + v, 0) / values.length)
    : null;
}

function topFiles(files: string[], limit = 5) {
  const counts = new Map<string, number>();
  for (const file of files) counts.set(file, (counts.get(file) ?? 0) + 1);
  return Array.from(counts, ([file, count]) => ({ file, count }))
    .sort((a, b) => b.count - a.count || a.file.localeCompare(b.file))
    .slice(0, limit);
}

router.get("/analytics", requireAuth, async (req: AuthRequest, res) => {
  const userId = requireUser(req, res);
  if (!userId) return;

  try {
    const recent = await prisma.review.findMany({
      where: { status: "completed", pullRequest: { repository: { userId } } },
      orderBy: { createdAt: "desc" },
      take: 500,
      select: {
        score: true,
        createdAt: true,
        pullRequest: {
          select: { number: true, repository: { select: { fullName: true } } },
        },
        findings: { where: { dismissed: false }, select: { severity: true, category: true, file: true } },
      },
    });

    const reviews = [...recent].reverse(); // oldest first
    const scored = reviews.filter((r) => r.score !== null);
    const findings = reviews.flatMap((r) => r.findings);

    const severities = { critical: 0, warning: 0, suggestion: 0, optimization: 0 };
    const categories = { security: 0, bug: 0, performance: 0, quality: 0, maintainability: 0 };
    for (const f of findings) {
      severities[f.severity] += 1;
      categories[f.category] += 1;
    }

    const byRepo = new Map<string, number[]>();
    for (const r of scored) {
      const name = r.pullRequest.repository.fullName;
      byRepo.set(name, [...(byRepo.get(name) ?? []), r.score as number]);
    }

    res.json({
      success: true,
      totals: {
        reviews: reviews.length,
        averageScore: average(scored.map((r) => r.score as number)),
        issues: findings.length,
        critical: severities.critical,
      },
      severities,
      categories,
      trend: scored.slice(-30).map((r) => ({
        label: `#${r.pullRequest.number}`,
        score: r.score as number,
        createdAt: r.createdAt,
      })),
      repositories: Array.from(byRepo, ([repository, scores]) => ({
        repository,
        averageScore: average(scores) as number,
        reviews: scores.length,
      }))
        .sort((a, b) => b.reviews - a.reviews || a.repository.localeCompare(b.repository))
        .slice(0, 8),
      topFiles: topFiles(findings.map((f) => f.file)),
    });
  } catch (err) {
    fail(res, "analytics", err);
  }
});

router.get("/security", requireAuth, async (req: AuthRequest, res) => {
  const userId = requireUser(req, res);
  if (!userId) return;

  try {
    const [findings, scoredReviews] = await Promise.all([
      prisma.finding.findMany({
        where: {
          category: "security",
          dismissed: false,
          review: { pullRequest: { repository: { userId } } },
        },
        orderBy: [{ severity: "asc" }, { review: { createdAt: "desc" } }],
        take: 200,
        include: {
          review: {
            select: {
              id: true,
              createdAt: true,
              pullRequest: {
                select: { number: true, repository: { select: { fullName: true } } },
              },
            },
          },
        },
      }),
      prisma.review.findMany({
        where: {
          status: "completed",
          securityScore: { not: null },
          pullRequest: { repository: { userId } },
        },
        orderBy: { createdAt: "desc" },
        take: 10,
        select: {
          securityScore: true,
          createdAt: true,
          pullRequest: { select: { number: true } },
        },
      }),
    ]);

    const counts = { critical: 0, warning: 0, suggestion: 0, optimization: 0 };
    for (const f of findings) counts[f.severity] += 1;

    res.json({
      success: true,
      counts,
      averageSecurityScore: average(scoredReviews.map((r) => r.securityScore as number)),
      trend: [...scoredReviews].reverse().map((r) => ({
        label: `#${r.pullRequest.number}`,
        score: r.securityScore as number,
        createdAt: r.createdAt,
      })),
      topFiles: topFiles(findings.map((f) => f.file)),
      findings: findings.map((f) => ({
        id: f.id,
        severity: f.severity,
        title: f.title,
        file: f.file,
        line: f.line,
        description: f.description,
        reviewId: f.review.id,
        repository: f.review.pullRequest.repository.fullName,
        prNumber: f.review.pullRequest.number,
        createdAt: f.review.createdAt,
      })),
    });
  } catch (err) {
    fail(res, "security findings", err);
  }
});

router.get("/pulls", requireAuth, async (req: AuthRequest, res) => {
  const userId = requireUser(req, res);
  if (!userId) return;

  try {
    const pulls = await prisma.pullRequest.findMany({
      where: { repository: { userId } },
      orderBy: { updatedAt: "desc" },
      take: 50,
      include: {
        repository: { select: { fullName: true } },
        _count: { select: { reviews: true } },
        reviews: {
          orderBy: { createdAt: "desc" },
          take: 1,
          include: { findings: { where: { dismissed: false }, select: { severity: true } } },
        },
      },
    });

    res.json({
      success: true,
      pulls: pulls.map((p) => {
        const latest = p.reviews[0];
        return {
          id: p.id,
          number: p.number,
          title: p.title,
          author: p.author,
          repository: p.repository.fullName,
          updatedAt: p.updatedAt,
          reviewCount: p._count.reviews,
          latest: latest
            ? {
                id: latest.id,
                status: latest.status,
                score: latest.score,
                counts: {
                  critical: latest.findings.filter((f) => f.severity === "critical").length,
                  warning: latest.findings.filter((f) => f.severity === "warning").length,
                  suggestion: latest.findings.filter((f) => f.severity === "suggestion").length,
                  optimization: latest.findings.filter((f) => f.severity === "optimization").length,
                },
              }
            : null,
        };
      }),
    });
  } catch (err) {
    fail(res, "pull requests", err);
  }
});

router.get("/repos-overview", requireAuth, async (req: AuthRequest, res) => {
  const userId = requireUser(req, res);
  if (!userId) return;

  try {
    const repos = await prisma.repository.findMany({
      where: { userId },
      include: {
        pullRequests: {
          select: { reviews: { select: { status: true, score: true, createdAt: true } } },
        },
      },
    });

    const overview = repos
      .map((repo) => {
        const reviews = repo.pullRequests.flatMap((p) => p.reviews);
        const scores = reviews
          .filter((r) => r.status === "completed" && r.score !== null)
          .map((r) => r.score as number);
        const last = reviews.reduce<Date | null>(
          (latest, r) => (!latest || r.createdAt > latest ? r.createdAt : latest),
          null
        );

        return {
          fullName: repo.fullName,
          owner: repo.owner,
          name: repo.name,
          pullRequests: repo.pullRequests.length,
          reviews: reviews.length,
          averageScore: average(scores),
          lastReviewAt: last,
        };
      })
      .sort((a, b) => {
        const at = a.lastReviewAt ? new Date(a.lastReviewAt).getTime() : 0;
        const bt = b.lastReviewAt ? new Date(b.lastReviewAt).getTime() : 0;
        return bt - at;
      });

    res.json({ success: true, repositories: overview });
  } catch (err) {
    fail(res, "repositories", err);
  }
});

export default router;