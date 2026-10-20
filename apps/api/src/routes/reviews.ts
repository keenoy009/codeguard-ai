import { Router } from "express";
import { prisma } from "../prisma";
import { requireAuth, AuthRequest } from "../middleware/requireAuth";

const router = Router();

router.get("/", requireAuth, async (req: AuthRequest, res) => {
  // Prisma ignores a filter whose value is undefined, which would return
  // everyone's reviews, so we refuse to continue without a user id.
  if (!req.userId) {
    return res.status(401).json({
      success: false,
      error: { code: "UNAUTHORIZED", message: "Not logged in" },
    });
  }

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
  if (!req.userId) {
    return res.status(401).json({
      success: false,
      error: { code: "UNAUTHORIZED", message: "Not logged in" },
    });
  }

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

export default router;