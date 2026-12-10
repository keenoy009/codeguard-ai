import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import express from "express";
import jwt from "jsonwebtoken";
import type { AddressInfo } from "net";
import type { Server } from "http";

const prismaMock = {
  review: { findFirst: vi.fn(), create: vi.fn(), update: vi.fn(), count: vi.fn() },
  user: { findUnique: vi.fn() },
};
const addReviewJob = vi.fn();
vi.mock("../prisma", () => ({ prisma: prismaMock }));
vi.mock("../queue", () => ({ addReviewJob }));
vi.mock("../githubToken", () => ({ getValidGithubToken: vi.fn(), GithubAuthError: class extends Error {} }));

let server: Server;
let base: string;

beforeAll(async () => {
  process.env.JWT_SECRET = "test-secret-test-secret";
  const { default: router } = await import("./reviews");
  const app = express();
  app.use(express.json());
  app.use("/api/reviews", router);
  server = app.listen(0);
  base = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
});
afterAll(() => server.close());

const existing = {
  id: "r1",
  pullRequestId: "pr1",
  pullRequest: { number: 7, repository: { owner: "me", name: "repo" } },
};

beforeEach(() => {
  vi.clearAllMocks();
  delete process.env.REVIEW_DAILY_LIMIT;
  prismaMock.review.count.mockResolvedValue(0);
  prismaMock.review.create.mockResolvedValue({ id: "r2" });
  prismaMock.user.findUnique.mockResolvedValue({ id: "user-1", githubId: "99" });
});

const rerun = () =>
  fetch(`${base}/api/reviews/r1/rerun`, {
    method: "POST",
    headers: { Authorization: `Bearer ${jwt.sign({ userId: "user-1", email: "a@b.c" }, process.env.JWT_SECRET as string)}` },
  });

describe("POST /api/reviews/:id/rerun", () => {
  it("queues a new review of the same pull request", async () => {
    prismaMock.review.findFirst.mockResolvedValueOnce(existing).mockResolvedValueOnce(null);
    const res = await rerun();
    expect(await res.json()).toEqual({ success: true, reviewId: "r2" });
    expect(prismaMock.review.findFirst.mock.calls[0][0].where).toEqual({
      id: "r1",
      pullRequest: { repository: { userId: "user-1" } },
    });
    expect(addReviewJob.mock.calls[0][0]).toMatchObject({ reviewId: "r2", owner: "me", repo: "repo", prNumber: 7, userId: "user-1" });
  });

  it("answers 404 for someone else's review", async () => {
    prismaMock.review.findFirst.mockResolvedValue(null);
    expect((await rerun()).status).toBe(404);
    expect(addReviewJob).not.toHaveBeenCalled();
  });

  it("reuses a review that is already running", async () => {
    prismaMock.review.findFirst.mockResolvedValueOnce(existing).mockResolvedValueOnce({ id: "running" });
    expect(await (await rerun()).json()).toEqual({ success: true, reviewId: "running" });
    expect(prismaMock.review.create).not.toHaveBeenCalled();
  });

  it("respects the daily limit", async () => {
    process.env.REVIEW_DAILY_LIMIT = "2";
    prismaMock.review.count.mockResolvedValue(2);
    prismaMock.review.findFirst.mockResolvedValueOnce(existing).mockResolvedValueOnce(null);
    const res = await rerun();
    expect(res.status).toBe(429);
    expect(addReviewJob).not.toHaveBeenCalled();
  });
});
