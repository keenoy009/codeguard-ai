import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import express from "express";
import jwt from "jsonwebtoken";
import type { AddressInfo } from "net";
import type { Server } from "http";

const updateMany = vi.fn();
const reviewFindFirst = vi.fn();
const reviewUpdateMany = vi.fn();
const addReviewJob = vi.fn();
vi.mock("../prisma", () => ({
  prisma: {
    finding: { updateMany },
    review: { findFirst: reviewFindFirst, updateMany: reviewUpdateMany, update: vi.fn() },
    user: { findUnique: vi.fn().mockResolvedValue({ id: "user-1", githubId: "99" }) },
  },
}));
vi.mock("../queue", () => ({ addReviewJob }));
vi.mock("../githubToken", () => ({ getValidGithubToken: vi.fn(), GithubAuthError: class extends Error {} }));

let server: Server;
let base: string;
const token = () => jwt.sign({ userId: "user-1", email: "a@b.c" }, process.env.JWT_SECRET as string);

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
beforeEach(() => {
  updateMany.mockReset();
  reviewFindFirst.mockReset();
  reviewUpdateMany.mockReset();
  addReviewJob.mockReset();
});

function patch(body: unknown, auth = true) {
  return fetch(`${base}/api/reviews/r1/findings/f1`, {
    method: "PATCH",
    headers: { "Content-Type": "application/json", ...(auth ? { Authorization: `Bearer ${token()}` } : {}) },
    body: JSON.stringify(body),
  });
}

describe("PATCH /api/reviews/:id/findings/:findingId", () => {
  it("requires login", async () => {
    expect((await patch({ dismissed: true }, false)).status).toBe(401);
    expect(updateMany).not.toHaveBeenCalled();
  });

  it("rejects a non-boolean value", async () => {
    expect((await patch({ dismissed: "yes" })).status).toBe(400);
    expect(updateMany).not.toHaveBeenCalled();
  });

  it("scopes the write to the logged-in user's repositories", async () => {
    updateMany.mockResolvedValue({ count: 1 });
    const res = await patch({ dismissed: true });
    expect(res.status).toBe(200);
    expect(updateMany.mock.calls[0][0].where).toEqual({
      id: "f1",
      reviewId: "r1",
      review: { pullRequest: { repository: { userId: "user-1" } } },
    });
    expect(updateMany.mock.calls[0][0].data).toEqual({ dismissed: true });
  });

  it("answers 404 for someone else's finding", async () => {
    updateMany.mockResolvedValue({ count: 0 });
    expect((await patch({ dismissed: false })).status).toBe(404);
  });
});

describe("POST /api/reviews/:id/retry", () => {
  const retry = () =>
    fetch(`${base}/api/reviews/r1/retry`, { method: "POST", headers: { Authorization: `Bearer ${token()}` } });
  const failedReview = (status = "failed") => ({
    id: "r1",
    status,
    pullRequest: { number: 7, repository: { owner: "me", name: "repo" } },
  });

  it("looks the review up through the logged-in user's repositories", async () => {
    reviewFindFirst.mockResolvedValue(null);
    expect((await retry()).status).toBe(404);
    expect(reviewFindFirst.mock.calls[0][0].where).toMatchObject({
      id: "r1",
      pullRequest: { repository: { userId: "user-1" } },
    });
  });

  it("refuses to retry a review that has not failed", async () => {
    reviewFindFirst.mockResolvedValue(failedReview("completed"));
    expect((await retry()).status).toBe(400);
    expect(addReviewJob).not.toHaveBeenCalled();
  });

  it("re-queues a failed review", async () => {
    reviewFindFirst.mockResolvedValue(failedReview());
    reviewUpdateMany.mockResolvedValue({ count: 1 });
    expect((await retry()).status).toBe(200);
    expect(addReviewJob).toHaveBeenCalledWith(
      expect.objectContaining({ reviewId: "r1", owner: "me", repo: "repo", prNumber: 7, userId: "user-1" })
    );
  });

  it("does not queue twice when two retries race", async () => {
    reviewFindFirst.mockResolvedValue(failedReview());
    reviewUpdateMany.mockResolvedValue({ count: 0 });
    expect((await retry()).status).toBe(200);
    expect(addReviewJob).not.toHaveBeenCalled();
  });
});
