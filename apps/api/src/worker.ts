import { Worker, UnrecoverableError } from "bullmq";
import axios from "axios";
import { redisConnection } from "./redis";
import { prisma } from "./prisma";
import { fetchPullRequest, fetchPullRequestFiles, upsertPullRequestComment } from "./github";
import { formatReviewComment } from "./lib/comment";
import { publicFrontendUrl } from "./lib/urls";
import { getValidGithubToken, GithubAuthError } from "./githubToken";
import { reviewPullRequest, AiConfigError } from "./ai";

const worker = new Worker(
  "review-pr",
  async (job) => {
    const { reviewId, owner, repo, prNumber, ownerGithubId, userId } = job.data;

    if (!reviewId) {
      throw new UnrecoverableError("Job has no reviewId (created by an older version)");
    }

    console.log(`Reviewing ${owner}/${repo}#${prNumber} (review ${reviewId}, job ${job.id})`);

    await prisma.review.update({
      where: { id: reviewId },
      data: { status: "processing", errorMessage: null },
    });

    // Jobs queued before userId existed only carry the owner's GitHub id
    const user = await prisma.user.findUnique({
      where: userId ? { id: userId } : { githubId: ownerGithubId },
    });

    if (!user) {
      throw new UnrecoverableError("No CodeGuard user is linked to this repo owner");
    }

    let token: string;
    try {
      token = await getValidGithubToken(user);
    } catch (err) {
      if (err instanceof GithubAuthError) {
        throw new UnrecoverableError(err.message);
      }
      throw err;
    }

    let pr;
    let files;
    try {
      pr = await fetchPullRequest(token, owner, repo, prNumber);
      files = await fetchPullRequestFiles(token, owner, repo, prNumber);
    } catch (err) {
      if (axios.isAxiosError(err) && err.response?.status === 401) {
        throw new UnrecoverableError("GitHub rejected the token, please reconnect GitHub");
      }
      throw err;
    }

    console.log(`PR "${pr.title}" has ${files.length} changed file(s)`);

    let review;
    try {
      review = await reviewPullRequest({ title: pr.title, body: pr.body, files });
    } catch (err) {
      if (err instanceof AiConfigError) throw new UnrecoverableError(err.message);
      throw err;
    }

    await prisma.$transaction([
      prisma.review.update({
        where: { id: reviewId },
        data: {
          status: "completed",
          score: review.score,
          summary: review.summary,
          securityScore: review.categories.security,
          qualityScore: review.categories.quality,
          performanceScore: review.categories.performance,
          maintainabilityScore: review.categories.maintainability,
          completedAt: new Date(),
        },
      }),
      prisma.finding.createMany({
        data: review.findings.map((f) => ({
          reviewId,
          severity: f.severity,
          category: f.category,
          title: f.title,
          file: f.file,
          line: f.line ?? null,
          description: f.description,
          recommendation: f.recommendation,
          suggestedFix: f.suggestedFix ?? null,
        })),
      }),
    ]);

    // Optional: post the summary on the pull request. A failure here must not fail the review.
    if (user.commentOnPrs) {
      try {
        const pullRequest = await prisma.pullRequest.findFirstOrThrow({
          where: { reviews: { some: { id: reviewId } } },
          select: { id: true, githubCommentId: true },
        });
        const base = publicFrontendUrl();
        const commentId = await upsertPullRequestComment(
          token,
          owner,
          repo,
          prNumber,
          formatReviewComment(review, base ? `${base}/reviews/${reviewId}` : null),
          pullRequest.githubCommentId
        );
        if (commentId !== pullRequest.githubCommentId) {
          await prisma.pullRequest.update({
            where: { id: pullRequest.id },
            data: { githubCommentId: commentId },
          });
        }
      } catch (err) {
        console.error("Could not post the PR comment:", axios.isAxiosError(err) ? err.response?.status : err);
      }
    }

    console.log(`Saved review: score ${review.score}/100, ${review.findings.length} finding(s)`);
    return { score: review.score, findings: review.findings.length };
  },
  { connection: redisConnection, concurrency: 2 }
);

worker.on("completed", (job) => console.log(`Job ${job.id} completed`));

worker.on("failed", async (job, err) => {
  console.log(`Job ${job?.id} failed: ${err.message}`);

  const reviewId = job?.data?.reviewId;
  if (!job || !reviewId) return;

  const isFinalAttempt =
    err.name === "UnrecoverableError" || job.attemptsMade >= (job.opts.attempts ?? 1);

  if (!isFinalAttempt) return;

  try {
    await prisma.review.update({
      where: { id: reviewId },
      data: { status: "failed", errorMessage: err.message.slice(0, 500) },
    });
  } catch (dbErr) {
    console.error("Could not mark review as failed:", dbErr);
  }
});

console.log("Worker started, waiting for jobs...");

// Let running jobs finish before the process exits (deploys, Ctrl+C)
async function shutdown() {
  console.log("Worker shutting down...");
  await worker.close();
  process.exit(0);
}
process.on("SIGTERM", shutdown);
process.on("SIGINT", shutdown);
