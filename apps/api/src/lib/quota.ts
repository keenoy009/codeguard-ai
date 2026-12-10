import { prisma } from "../prisma";

export const LIMIT_MESSAGE_PREFIX = "Daily review limit";

export function dailyLimit(): number {
  const n = Number(process.env.REVIEW_DAILY_LIMIT ?? 25);
  return Number.isFinite(n) && n > 0 ? Math.floor(n) : 25;
}

// Reviews the user's repositories started in the last 24 hours. Reviews that were refused
// because of the limit do not count against it.
export async function reviewsInLast24h(userId: string): Promise<number> {
  return prisma.review.count({
    where: {
      pullRequest: { repository: { userId } },
      createdAt: { gte: new Date(Date.now() - 24 * 60 * 60 * 1000) },
      NOT: { errorMessage: { startsWith: LIMIT_MESSAGE_PREFIX } },
    },
  });
}

export function limitMessage(limit: number): string {
  return `${LIMIT_MESSAGE_PREFIX} of ${limit} reached. Retry this review tomorrow.`;
}
