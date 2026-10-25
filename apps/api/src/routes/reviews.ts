import { Router, Response } from "express";
import axios from "axios";
import { prisma } from "../prisma";
import { requireAuth, AuthRequest } from "../middleware/requireAuth";
import { getValidGithubToken, GithubAuthError } from "../githubToken";

const router = Router();

function unauthorized(res: Response) {
  return res.status(401).json({
    success: false,
    error: { code: "UNAUTHORIZED", message: "Not logged in" },
  });
}

router.get("/", requireAuth, async (req: AuthRequest, res) => {
  // Prisma ignores a filter whose value is undefined, which would return
  // everyone's reviews, so we refuse to continue without a user id.
  if (!req.userId) return unauthorized(res);

  try {
    const reviews = await prisma.review.findMany({
      where: { pullRequest: { repository: { userId: req.userId } } },
      orderBy: { createdAt: "desc" },
      take: 50,
      include: {
        pullRequest: { include: { repository: true } },
        findings: { select: { severity: true } },
      },
    });

    res.json({
      success: true,
      reviews: reviews.map((r) => ({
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
    console.error("Failed to list reviews:", err);
    res.status(500).json({
      success: false,
      error: { code: "INTERNAL_ERROR", message: "Could not load reviews" },
    });
  }
});

router.get("/:id", requireAuth, async (req: AuthRequest, res) => {
  if (!req.userId) return unauthorized(res);

  const reviewId = req.params.id as string;

  try {
    const review = await prisma.review.findFirst({
      where: {
        id: reviewId,
        pullRequest: { repository: { userId: req.userId } },
      },
      include: {
        pullRequest: { include: { repository: true } },
        findings: { orderBy: { severity: "asc" } },
      },
    });

    if (!review) {
      return res.status(404).json({
        success: false,
        error: { code: "REVIEW_NOT_FOUND", message: "Review could not be found" },
      });
    }

    res.json({
      success: true,
      review: {
        id: review.id,
        status: review.status,
        score: review.score,
        summary: review.summary,
        errorMessage: review.errorMessage,
        categoryScores: {
          security: review.securityScore,
          quality: review.qualityScore,
          performance: review.performanceScore,
          maintainability: review.maintainabilityScore,
        },
        createdAt: review.createdAt,
        completedAt: review.completedAt,
        repository: {
          owner: review.pullRequest.repository.owner,
          name: review.pullRequest.repository.name,
          fullName: review.pullRequest.repository.fullName,
        },
        pullRequest: {
          number: review.pullRequest.number,
          title: review.pullRequest.title,
          author: review.pullRequest.author,
        },
        findings: review.findings,
      },
    });
  } catch (err) {
    console.error("Failed to load review:", err);
    res.status(500).json({
      success: false,
      error: { code: "INTERNAL_ERROR", message: "Could not load review" },
    });
  }
});

// Extra PR details for the review page sidebar (branches, reviewers, labels...)
router.get("/:id/pr", requireAuth, async (req: AuthRequest, res) => {
  if (!req.userId) return unauthorized(res);

  const reviewId = req.params.id as string;

  try {
    const review = await prisma.review.findFirst({
      where: {
        id: reviewId,
        pullRequest: { repository: { userId: req.userId } },
      },
      include: { pullRequest: { include: { repository: true } } },
    });

    if (!review) {
      return res.status(404).json({
        success: false,
        error: { code: "REVIEW_NOT_FOUND", message: "Review could not be found" },
      });
    }

    // "Better than X% of reviewed PRs", from stored scores. Only shown when
    // there are enough other reviews for the number to mean something.
    let betterThanPercent: number | null = null;
    if (review.score !== null) {
      const others = await prisma.review.count({
        where: { status: "completed", score: { not: null }, id: { not: review.id } },
      });
      if (others >= 5) {
        const lower = await prisma.review.count({
          where: {
            status: "completed",
            score: { lt: review.score },
            id: { not: review.id },
          },
        });
        betterThanPercent = Math.round((lower / others) * 100);
      }
    }

    const user = await prisma.user.findUnique({ where: { id: req.userId } });
    if (!user) return unauthorized(res);

    const token = await getValidGithubToken(user);
    const { owner, name } = review.pullRequest.repository;
    const number = review.pullRequest.number;
    const headers = { Authorization: `Bearer ${token}` };
    const base = `https://api.github.com/repos/${owner}/${name}/pulls/${number}`;

    const [prRes, reviewsRes] = await Promise.all([
      axios.get(base, { headers }),
      axios.get(`${base}/reviews`, { headers, params: { per_page: 50 } }),
    ]);

    const pr = prRes.data;

    // Latest approve / request-changes decision per reviewer
    const decisions = new Map<string, string>();
    for (const r of reviewsRes.data) {
      if (r.state === "APPROVED" || r.state === "CHANGES_REQUESTED") {
        decisions.set(r.user.login, r.state);
      }
    }
    for (const r of pr.requested_reviewers ?? []) {
      if (!decisions.has(r.login)) decisions.set(r.login, "PENDING");
    }

    res.json({
      success: true,
      betterThanPercent,
      pr: {
        state: pr.merged ? "merged" : pr.state,
        baseBranch: pr.base.ref,
        headBranch: pr.head.ref,
        commits: pr.commits,
        additions: pr.additions,
        deletions: pr.deletions,
        changedFiles: pr.changed_files,
        authorAvatar: pr.user.avatar_url,
        labels: (pr.labels ?? []).map((l: any) => ({ name: l.name, color: l.color })),
        milestone: pr.milestone
          ? {
              title: pr.milestone.title,
              closed: pr.milestone.closed_issues,
              total: pr.milestone.open_issues + pr.milestone.closed_issues,
            }
          : null,
        reviewers: Array.from(decisions, ([login, state]) => ({ login, state })),
      },
    });
  } catch (err) {
    const needsReconnect =
      err instanceof GithubAuthError ||
      (axios.isAxiosError(err) && err.response?.status === 401);

    if (needsReconnect) {
      return res.status(400).json({
        success: false,
        error: {
          code: "GITHUB_RECONNECT_REQUIRED",
          message: "Reconnect GitHub to load pull request details",
        },
      });
    }

    console.error("Failed to load PR details:", err);
    res.status(502).json({
      success: false,
      error: { code: "GITHUB_REQUEST_FAILED", message: "Could not reach GitHub" },
    });
  }
});

export default router;