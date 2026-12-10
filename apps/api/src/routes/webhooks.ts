import { Router } from "express";
import { prisma } from "../prisma";
import { addReviewJob } from "../queue";
import { verifySignature } from "../lib/signature";
import { redisConnection } from "../redis";
import { dailyLimit, reviewsInLast24h, limitMessage, LIMIT_MESSAGE_PREFIX } from "../lib/quota";

const router = Router();

// "ready_for_review": a draft became a real pull request, review it now
const REVIEW_ACTIONS = ["opened", "synchronize", "reopened", "ready_for_review"];

// Saves the repository and pull request for one user and queues a review. Returns false when
// the user is over their daily limit (a visible "failed" review explains why).
async function queueReviewFor(
  userId: string,
  payload: { number: number; repository: any; pull_request: any },
  ownerGithubId: string
): Promise<boolean> {
  const { number, repository, pull_request } = payload;

  const dbRepo = await prisma.repository.upsert({
    where: { userId_githubRepoId: { userId, githubRepoId: String(repository.id) } },
    update: {
      owner: repository.owner.login,
      name: repository.name,
      fullName: repository.full_name,
    },
    create: {
      userId,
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

  const limit = dailyLimit();
  if ((await reviewsInLast24h(userId)) >= limit) {
    // Leave one explanation per pull request instead of one per push
    const latest = await prisma.review.findFirst({
      where: { pullRequestId: dbPr.id },
      orderBy: { createdAt: "desc" },
      select: { errorMessage: true },
    });
    if (!latest?.errorMessage?.startsWith(LIMIT_MESSAGE_PREFIX)) {
      await prisma.review.create({
        data: { pullRequestId: dbPr.id, status: "failed", errorMessage: limitMessage(limit) },
      });
    }
    console.log(`User ${userId} is over the daily review limit (${limit}), skipped ${repository.full_name}#${number}`);
    return false;
  }

  const review = await prisma.review.create({ data: { pullRequestId: dbPr.id } });

  try {
    await addReviewJob({
      reviewId: review.id,
      owner: repository.owner.login,
      repo: repository.name,
      prNumber: number,
      ownerGithubId,
      userId,
    });
  } catch (queueErr) {
    await prisma.review.update({
      where: { id: review.id },
      data: { status: "failed", errorMessage: "Could not queue review job" },
    });
    throw queueErr;
  }

  console.log(`Review ${review.id} queued for ${repository.full_name}#${number}`);
  return true;
}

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

  // Drafts are work in progress: wait until the author marks them ready (saves AI budget)
  if (pull_request.draft === true) {
    return res.status(200).json({ received: true, queued: false, reason: "draft" });
  }

  // GitHub redelivers on timeouts and manual "Redeliver": handle each delivery once
  const delivery = req.headers["x-github-delivery"] as string | undefined;
  const dedupeKey = delivery ? `webhook:delivery:${delivery}` : null;
  if (dedupeKey) {
    try {
      const first = await redisConnection.set(dedupeKey, "1", "EX", 86400, "NX");
      if (first === null) {
        return res.status(200).json({ received: true, queued: false, duplicate: true });
      }
    } catch {
      // Redis hiccup: better to risk a duplicate review than to drop the event
    }
  }

  try {
    const ownerGithubId = String(repository.owner.id);

    // Everyone who enabled reviews on this repository gets their own review (this also
    // covers organisation repos). Older hand-made webhooks fall back to the repo owner.
    const enabled = await prisma.repository.findMany({
      where: { githubRepoId: String(repository.id), webhookId: { not: null } },
      select: { userId: true },
    });
    let userIds = Array.from(new Set(enabled.map((r) => r.userId)));

    if (userIds.length === 0) {
      const owner = await prisma.user.findUnique({ where: { githubId: ownerGithubId } });
      if (owner) userIds = [owner.id];
    }

    if (userIds.length === 0) {
      console.log(`Ignored ${repository.full_name}#${number}: nobody has enabled reviews for it`);
      return res.status(200).json({ received: true, queued: false });
    }

    let queued = 0;
    for (const userId of userIds) {
      if (await queueReviewFor(userId, { number, repository, pull_request }, ownerGithubId)) {
        queued += 1;
      }
    }

    return res.status(200).json({ received: true, queued: queued > 0 });
  } catch (err) {
    console.error("Webhook handling failed:", err);
    if (dedupeKey) await redisConnection.del(dedupeKey).catch(() => {});
    return res.status(500).json({ error: "Could not queue review" });
  }
});

export default router;
