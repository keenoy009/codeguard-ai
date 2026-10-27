import { Router } from "express";
import { prisma } from "../prisma";
import { redisConnection } from "../redis";
import { reviewQueue } from "../queue";
import { requireAuth } from "../middleware/requireAuth";

const router = Router();

function withTimeout<T>(work: PromiseLike<T>, ms = 2000): Promise<T> {
  return Promise.race([
    Promise.resolve(work),
    new Promise<never>((_, reject) => setTimeout(() => reject(new Error("timeout")), ms)),
  ]);
}

async function isUp(work: () => PromiseLike<unknown>): Promise<boolean> {
  try {
    await withTimeout(work());
    return true;
  } catch {
    return false;
  }
}

// Only yes/no answers and the model name: no secrets and no other user's data
router.get("/status", requireAuth, async (req, res) => {
  const [database, redis] = await Promise.all([
    isUp(() => prisma.$queryRaw`SELECT 1`),
    isUp(() => redisConnection.ping()),
  ]);

  let workers: number | null = null;
  try {
    workers = Object.keys(await withTimeout(reviewQueue.getWorkers())).length;
  } catch {
    workers = null;
  }

  res.json({
    success: true,
    database,
    redis,
    workers,
    ai: {
      configured: Boolean(process.env.OPENROUTER_API_KEY),
      model: process.env.OPENROUTER_MODEL ?? null,
    },
    webhookSecretConfigured: Boolean(process.env.GITHUB_WEBHOOK_SECRET),
    githubOauthConfigured: Boolean(
      process.env.GITHUB_CLIENT_ID && process.env.GITHUB_CLIENT_SECRET
    ),
  });
});

export default router;