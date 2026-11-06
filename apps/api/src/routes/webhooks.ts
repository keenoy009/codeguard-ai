import { Router } from "express";
import { prisma } from "../prisma";
import { addReviewJob } from "../queue";
import { verifySignature } from "../lib/signature";
import { redisConnection } from "../redis";

const router = Router();

const REVIEW_ACTIONS = ["opened", "synchronize", "reopened"];

router.post("/github", async (req: any, res) => {
  const signature = req.headers["x-hub-signature-256"] as string | undefined;

  if (!verifySignature(req.rawBody, signature, process.env.GITHUB_WEBHOOK_SECRET)) {
    console.log("Webhook rejected: invalid signature");
    return res.status(401).json({ error: "Invalid signature" });
  }

  const event = req.headers["x-github-event"];
  const { action, number, repository, pull_request } = req.body;

  if (event !== "pull_request" || !REVIEW_ACTIONS.includes(action)) {
    return res.status(200).json({ received: true, queued: false });
  }

  if (!repository || !pull_request) {
    return res.status(400).json({ error: "Malformed payload" });
  }

  // GitHub redelivers on timeouts and manual "Redeliver": handle each delivery once
  const delivery = req.headers["x-github-delivery"] as string | undefined;
  const dedupeKey = delivery ? `webhook:delivery:${delivery}` : null;
  if (dedupeKey) {
    try {
      const first = await redisConnection.set(dedupeKey, "1", "EX", 86400, "NX");
      if (first === null) return res.status(200).json({ received: true, queued: false, duplicate: true });
    } catch {
      // Redis hiccup: better to risk a duplicate review than to drop the event
    }
  }

  try {
    const ownerGithubId = String(repository.owner.id);

    // Repos enabled from the dashboard belong to whoever enabled them (this also covers
    // organisation repos); older hand-made webhooks fall back to the repository owner.
    const enabledRepo = await prisma.repository.findFirst({
      where: { githubRepoId: String(repository.id), webhookId: { not: null } },
    });
    const user = await prisma.user.findUnique({
      where: enabledRepo ? { id: enabledRepo.userId } : { githubId: ownerGithubId },
    });

    if (!user) {
      console.log(`Ignored ${repository.full_name}#${number}: owner has no CodeGuard account`);
      return res.status(200).json({ received: true, queued: false });
    }

    const dbRepo = await prisma.repository.upsert({
      where: {
        userId_githubRepoId: {
          userId: user.id,
          githubRepoId: String(repository.id),
        },
      },
      update: {
        owner: repository.owner.login,
        name: repository.name,
        fullName: repository.full_name,
      },
      create: {
        userId: user.id,
        githubRepoId: String(repository.id),
        owner: repository.owner.login,
        name: repository.name,
        fullName: repository.full_name,
      },
    });

    const dbPr = await prisma.pullRequest.upsert({
      where: { repositoryId_number: { repositoryId: dbRepo.id, number } },
      update: { title: pull_request.title, author: pull_request.user.login },
      create: {
        repositoryId: dbRepo.id,
        number,
        title: pull_request.title,
        author: pull_request.user.login,
      },
    });

    const review = await prisma.review.create({
      data: { pullRequestId: dbPr.id },
    });

    try {
      await addReviewJob({
        reviewId: review.id,
        owner: repository.owner.login,
        repo: repository.name,
        prNumber: number,
        ownerGithubId,
        userId: user.id,
      });
    } catch (queueErr) {
      await prisma.review.update({
        where: { id: review.id },
        data: { status: "failed", errorMessage: "Could not queue review job" },
      });
      throw queueErr;
    }

    console.log(`Review ${review.id} queued for ${repository.full_name}#${number}`);
    return res.status(200).json({ received: true, queued: true });
  } catch (err) {
    console.error("Webhook handling failed:", err);
    if (dedupeKey) await redisConnection.del(dedupeKey).catch(() => {});
    return res.status(500).json({ error: "Could not queue review" });
  }
});

export default router;