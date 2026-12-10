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

function topFiles(files: string[], limit = 6) {
  const counts = new Map<string, number>();
  for (const file of files) counts.set(file, (counts.get(file) ?? 0) + 1);
  return Array.from(counts, ([file, count]) => ({ file, count }))
    .sort((a, b) => b.count - a.count || a.file.localeCompare(b.file))
    .slice(0, limit);
}

// Every repository of the user, with its pull requests and their reviews
router.get("/repo-groups", requireAuth, async (req: AuthRequest, res) => {
  const userId = requireUser(req, res);
  if (!userId) return;

  try {
    const repos = await prisma.repository.findMany({
      where: { userId },
      take: 100,
      include: {
        pullRequests: {
          orderBy: { updatedAt: "desc" },
          take: 50,
          include: {
            reviews: {
              orderBy: { createdAt: "desc" },
              take: 20,
              include: { findings: { where: { dismissed: false }, select: { severity: true } } },
            },
          },
        },
      },
    });

    res.json({
      success: true,
      repositories: repos.map((repo) => ({
        id: repo.id,
        fullName: repo.fullName,
        owner: repo.owner,
        name: repo.name,
        webhookEnabled: repo.webhookId !== null,
        pullRequests: repo.pullRequests.map((pr) => ({
          id: pr.id,
          number: pr.number,
          title: pr.title,
          author: pr.author,
          updatedAt: pr.updatedAt,
          reviews: pr.reviews.map((r) => ({
            id: r.id,
            status: r.status,
            score: r.score,
            createdAt: r.createdAt,
            completedAt: r.completedAt,
            counts: {
              critical: r.findings.filter((f) => f.severity === "critical").length,
              warning: r.findings.filter((f) => f.severity === "warning").length,
              suggestion: r.findings.filter((f) => f.severity === "suggestion").length,
              optimization: r.findings.filter((f) => f.severity === "optimization").length,
            },
          })),
        })),
      })),
    });
  } catch (err) {
    fail(res, "repositories", err);
  }
});

// Analytics for one repository (404 if it is not the user's)
router.get("/repo-analytics/:id", requireAuth, async (req: AuthRequest, res) => {
  const userId = requireUser(req, res);
  if (!userId) return;

  const repoId = req.params.id as string;

  try {
    const repo = await prisma.repository.findFirst({
      where: { id: repoId, userId },
      select: {
        id: true,
        fullName: true,
        owner: true,
        name: true,
        _count: { select: { pullRequests: true } },
      },
    });

    if (!repo) {
      return res.status(404).json({
        success: false,
        error: { code: "REPOSITORY_NOT_FOUND", message: "Repository could not be found" },
      });
    }

    const recent = await prisma.review.findMany({
      where: { status: "completed", pullRequest: { repositoryId: repo.id } },
      orderBy: { createdAt: "desc" },
      take: 500,
      select: {
        id: true,
        score: true,
        securityScore: true,
        qualityScore: true,
        performanceScore: true,
        maintainabilityScore: true,
        createdAt: true,
        pullRequest: { select: { number: true, title: true } },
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

    const pick = (values: (number | null)[]) =>
      average(values.filter((v): v is number => v !== null));

    // Reviews are oldest first, so the last one seen for a PR is its latest
    const pullMap = new Map<
      number,
      {
        number: number;
        title: string;
        reviews: number;
        latestScore: number | null;
        latestReviewId: string;
        issues: number;
        critical: number;
      }
    >();
    for (const r of reviews) {
      const previous = pullMap.get(r.pullRequest.number);
      pullMap.set(r.pullRequest.number, {
        number: r.pullRequest.number,
        title: r.pullRequest.title,
        reviews: (previous?.reviews ?? 0) + 1,
        latestScore: r.score,
        latestReviewId: r.id,
        issues: r.findings.length,
        critical: r.findings.filter((f) => f.severity === "critical").length,
      });
    }

    const first = scored[0]?.score ?? null;
    const last = scored[scored.length - 1]?.score ?? null;

    res.json({
      success: true,
      repository: {
        id: repo.id,
        fullName: repo.fullName,
        owner: repo.owner,
        name: repo.name,
        pullRequests: repo._count.pullRequests,
      },
      totals: {
        reviews: reviews.length,
        averageScore: average(scored.map((r) => r.score as number)),
        issues: findings.length,
        critical: severities.critical,
        scoreChange: scored.length >= 2 && first !== null && last !== null ? last - first : null,
      },
      categoryScores: {
        security: pick(reviews.map((r) => r.securityScore)),
        quality: pick(reviews.map((r) => r.qualityScore)),
        performance: pick(reviews.map((r) => r.performanceScore)),
        maintainability: pick(reviews.map((r) => r.maintainabilityScore)),
      },
      severities,
      categories,
      trend: scored.slice(-30).map((r) => ({
        label: `#${r.pullRequest.number}`,
        score: r.score as number,
        createdAt: r.createdAt,
      })),
      topFiles: topFiles(findings.map((f) => f.file)),
      pulls: Array.from(pullMap.values())
        .sort((a, b) => b.number - a.number)
        .slice(0, 20),
    });
  } catch (err) {
    fail(res, "repository analytics", err);
  }
});

export default router;