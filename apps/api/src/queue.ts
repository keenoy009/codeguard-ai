import { Queue } from "bullmq";
import { redisConnection } from "./redis";

export const reviewQueue = new Queue("review-pr", {
  connection: redisConnection,
  defaultJobOptions: {
    attempts: 3,
    backoff: { type: "exponential", delay: 5000 },
    removeOnComplete: 100,
    removeOnFail: 500,
  },
});

export async function addReviewJob(data: {
  reviewId: string;
  owner: string;
  repo: string;
  prNumber: number;
  ownerGithubId: string;
  userId?: string;
}) {
  return reviewQueue.add("review", data);
}