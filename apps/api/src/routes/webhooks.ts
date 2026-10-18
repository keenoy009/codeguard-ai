import { Router } from "express";
import crypto from "crypto";
import { prisma } from "../prisma";
import { addReviewJob } from "../queue";

const router = Router();

const REVIEW_ACTIONS = ["opened", "synchronize", "reopened"];

function verifySignature(payload: Buffer, signature: string | undefined): boolean {
  if (!signature) return false;

  const secret = process.env.GITHUB_WEBHOOK_SECRET as string;
  const expected =
    "sha256=" + crypto.createHmac("sha256", secret).update(payload).digest("hex");

  if (signature.length !== expected.length) return false;

  return crypto.timingSafeEqual(Buffer.from(signature), Buffer.from(expected));
}

router.post("/github", async (req: any, res) => {
  const signature = req.headers["x-hub-signature-256"] as string | undefined;

  if (!verifySignature(req.rawBody, signature)) {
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

  try {
    const ownerGithubId = String(repository.owner.id);

    const user = await prisma.user.findUnique({
      where: { githubId: ownerGithubId },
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
    return res.status(500).json({ error: "Could not queue review" });
  }
});

export default router;