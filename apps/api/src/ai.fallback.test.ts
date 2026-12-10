import { beforeEach, describe, expect, it, vi } from "vitest";

const post = vi.hoisted(() => vi.fn());
vi.mock("axios", () => ({
  default: { post, isAxiosError: (e: any) => !!e?.isAxiosError },
}));

import { AiConfigError, parseModels, reviewPullRequest } from "./ai";

const goodReview = {
  score: 90,
  summary: "ok",
  categories: { security: 90, quality: 90, performance: 90, maintainability: 90 },
  findings: [],
};
const reply = (content: unknown) => ({
  data: { choices: [{ message: { content: JSON.stringify(content) } }] },
});
const httpError = (status: number) =>
  Object.assign(new Error("http"), { isAxiosError: true, response: { status, data: {} } });
const pr = { title: "t", body: "", files: [{ filename: "a.ts", patch: "+x" }] };

beforeEach(() => {
  post.mockReset();
  process.env.OPENROUTER_API_KEY = "key";
});

describe("parseModels", () => {
  it("splits, trims and drops empties", () => {
    expect(parseModels(" a:free , b ,, c ")).toEqual(["a:free", "b", "c"]);
    expect(parseModels(undefined)).toEqual([]);
  });
});

describe("model fallback", () => {
  it("moves on to the next model when one is gone or busy", async () => {
    process.env.OPENROUTER_MODEL = "dead:free,busy:free,good:free";
    post
      .mockRejectedValueOnce(httpError(404))
      .mockRejectedValueOnce(httpError(429))
      .mockResolvedValueOnce(reply(goodReview));
    const review = await reviewPullRequest(pr);
    expect(review.score).toBe(90);
    expect(post.mock.calls.map((c) => c[1].model)).toEqual(["dead:free", "busy:free", "good:free"]);
  });

  it("moves on when a model answers with something that is not a valid review", async () => {
    process.env.OPENROUTER_MODEL = "chatty,good";
    post.mockResolvedValueOnce(reply({ nonsense: true })).mockResolvedValueOnce(reply(goodReview));
    expect((await reviewPullRequest(pr)).score).toBe(90);
  });

  it("stops at once on a bad API key, since other models would fail too", async () => {
    process.env.OPENROUTER_MODEL = "a,b";
    post.mockRejectedValue(httpError(401));
    await expect(reviewPullRequest(pr)).rejects.toBeInstanceOf(AiConfigError);
    expect(post).toHaveBeenCalledTimes(1);
  });

  it("reports a config error when every model is missing", async () => {
    process.env.OPENROUTER_MODEL = "a,b";
    post.mockRejectedValue(httpError(404));
    const err = await reviewPullRequest(pr).catch((e) => e);
    expect(err).toBeInstanceOf(AiConfigError);
    expect(post).toHaveBeenCalledTimes(2);
  });

  it("fails clearly when no model is configured", async () => {
    delete process.env.OPENROUTER_MODEL;
    await expect(reviewPullRequest(pr)).rejects.toBeInstanceOf(AiConfigError);
  });
});
