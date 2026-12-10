import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import crypto from "crypto";
import express from "express";
import type { AddressInfo } from "net";
import type { Server } from "http";

const prismaMock = {
  repository: { findMany: vi.fn(), upsert: vi.fn() },
  user: { findUnique: vi.fn() },
  pullRequest: { upsert: vi.fn() },
  review: { count: vi.fn(), create: vi.fn(), findFirst: vi.fn(), update: vi.fn() },
};
const addReviewJob = vi.fn();
vi.mock("../prisma", () => ({ prisma: prismaMock }));
vi.mock("../queue", () => ({ addReviewJob }));
vi.mock("../redis", () => ({
  redisConnection: { set: vi.fn().mockResolvedValue("OK"), del: vi.fn() },
}));

const SECRET = "hook-secret";
let server: Server;
let base: string;

beforeAll(async () => {
  process.env.GITHUB_WEBHOOK_SECRET = SECRET;
  const { default: router } = await import("./webhooks");
  const app = express();
  app.use(express.json({ verify: (req: any, _res, buf) => (req.rawBody = buf) }));
  app.use("/api/webhooks", router);
  server = app.listen(0);
  base = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
});
afterAll(() => server.close());

const payload = {
  action: "opened",
  number: 5,
  repository: { id: 42, name: "repo", full_name: "me/repo", owner: { id: 7, login: "me" } },
  pull_request: { title: "T", user: { login: "dev" } },
};

function send(body: unknown, opts: { event?: string; secret?: string } = {}) {
  const raw = JSON.stringify(body);
  const sig =
    "sha256=" + crypto.createHmac("sha256", opts.secret ?? SECRET).update(raw).digest("hex");
  return fetch(`${base}/api/webhooks/github`, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      "x-hub-signature-256": sig,
      "x-github-event": opts.event ?? "pull_request",
    },
    body: raw,
  });
}

beforeEach(() => {
  vi.clearAllMocks();
  delete process.env.REVIEW_DAILY_LIMIT;
  prismaMock.repository.upsert.mockResolvedValue({ id: "repo-row" });
  prismaMock.pullRequest.upsert.mockResolvedValue({ id: "pr-row" });
  prismaMock.review.count.mockResolvedValue(0);
  prismaMock.review.create.mockResolvedValue({ id: "review-1" });
  prismaMock.review.findFirst.mockResolvedValue(null);
});

describe("GitHub webhook", () => {
  it("rejects a bad signature", async () => {
    expect((await send(payload, { secret: "wrong" })).status).toBe(401);
    expect(addReviewJob).not.toHaveBeenCalled();
  });

  it("ignores events that are not pull request openings", async () => {
    const res = await send(payload, { event: "push" });
    expect((await res.json()).queued).toBe(false);
    expect((await send({ ...payload, action: "closed" })).status).toBe(200);
    expect(addReviewJob).not.toHaveBeenCalled();
  });

  it("queues one review per user who enabled the repository", async () => {
    prismaMock.repository.findMany.mockResolvedValue([{ userId: "u1" }, { userId: "u2" }]);
    const res = await send(payload);
    expect((await res.json()).queued).toBe(true);
    expect(addReviewJob).toHaveBeenCalledTimes(2);
    expect(addReviewJob.mock.calls.map((c) => c[0].userId).sort()).toEqual(["u1", "u2"]);
  });

  it("falls back to the repository owner for older hand-made webhooks", async () => {
    prismaMock.repository.findMany.mockResolvedValue([]);
    prismaMock.user.findUnique.mockResolvedValue({ id: "owner-user" });
    await send(payload);
    expect(prismaMock.user.findUnique.mock.calls[0][0].where).toEqual({ githubId: "7" });
    expect(addReviewJob.mock.calls[0][0].userId).toBe("owner-user");
  });

  it("skips draft pull requests", async () => {
    prismaMock.repository.findMany.mockResolvedValue([{ userId: "u1" }]);
    const res = await send({ ...payload, pull_request: { ...payload.pull_request, draft: true } });
    expect(await res.json()).toMatchObject({ queued: false, reason: "draft" });
    expect(addReviewJob).not.toHaveBeenCalled();
  });

  it("reviews a draft once it is marked ready for review", async () => {
    prismaMock.repository.findMany.mockResolvedValue([{ userId: "u1" }]);
    const res = await send({ ...payload, action: "ready_for_review", pull_request: { ...payload.pull_request, draft: false } });
    expect((await res.json()).queued).toBe(true);
    expect(addReviewJob).toHaveBeenCalledTimes(1);
  });

  it("does nothing when nobody has enabled the repository", async () => {
    prismaMock.repository.findMany.mockResolvedValue([]);
    prismaMock.user.findUnique.mockResolvedValue(null);
    const res = await send(payload);
    expect(res.status).toBe(200);
    expect(addReviewJob).not.toHaveBeenCalled();
  });

  it("refuses to queue past the daily limit and leaves a visible explanation", async () => {
    process.env.REVIEW_DAILY_LIMIT = "3";
    prismaMock.repository.findMany.mockResolvedValue([{ userId: "u1" }]);
    prismaMock.review.count.mockResolvedValue(3);
    const res = await send(payload);
    expect((await res.json()).queued).toBe(false);
    expect(addReviewJob).not.toHaveBeenCalled();
    const created = prismaMock.review.create.mock.calls[0][0].data;
    expect(created.status).toBe("failed");
    expect(created.errorMessage).toContain("Daily review limit of 3");
  });

  it("does not pile up limit messages on every push", async () => {
    process.env.REVIEW_DAILY_LIMIT = "1";
    prismaMock.repository.findMany.mockResolvedValue([{ userId: "u1" }]);
    prismaMock.review.count.mockResolvedValue(1);
    prismaMock.review.findFirst.mockResolvedValue({
      errorMessage: "Daily review limit of 1 reached. Retry this review tomorrow.",
    });
    await send(payload);
    expect(prismaMock.review.create).not.toHaveBeenCalled();
  });
});
