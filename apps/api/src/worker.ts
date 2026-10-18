import { Worker, UnrecoverableError } from "bullmq";
import axios from "axios";
import { redisConnection } from "./redis";
import { prisma } from "./prisma";
import { fetchPullRequest, fetchPullRequestFiles } from "./github";
import { getValidGithubToken, GithubAuthError } from "./githubToken";
import { reviewPullRequest } from "./ai";

const worker = new Worker(
  "review-pr",
  async (job) => {
    const { reviewId, owner, repo, prNumber, ownerGithubId } = job.data;

    if (!reviewId) {
      throw new UnrecoverableError("Job has no reviewId (created by an older version)");
    }

    console.log(`Reviewing ${owner}/${repo}#${prNumber} (review ${reviewId}, job ${job.id})`);

    await prisma.review.update({
      where: { id: reviewId },
      data: { status: "processing", errorMessage: null },
    });

    const user = await prisma.user.findUnique({
      where: { githubId: ownerGithubId },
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

    const review = await reviewPullRequest({
      title: pr.title,
      body: pr.body,
      files,
    });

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