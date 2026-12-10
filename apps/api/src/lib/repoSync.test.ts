import { beforeAll, beforeEach, describe, expect, it, vi } from "vitest";

const prismaMock = {
  user: { findUnique: vi.fn(), update: vi.fn() },
  repository: { count: vi.fn(), findMany: vi.fn() },
};
const axiosGet = vi.fn();
const enableRepoReviews = vi.fn();
vi.mock("../prisma", () => ({ prisma: prismaMock }));
vi.mock("axios", () => ({ default: { get: axiosGet } }));
vi.mock("../githubToken", () => ({ getValidGithubToken: vi.fn().mockResolvedValue("gh-token") }));
vi.mock("./webhookSetup", () => ({
  enableRepoReviews,
  webhookTarget: vi.fn().mockResolvedValue({ url: "https://x/api/webhooks/github", secret: "s" }),
}));

let syncRepositories: typeof import("./repoSync").syncRepositories;
beforeAll(async () => {
  ({ syncRepositories } = await import("./repoSync"));
});

const repo = (id: number, admin: boolean, extra: object = {}) => ({
  id,
  name: `r${id}`,
  full_name: `me/r${id}`,
  owner: { login: "me" },
  permissions: { admin },
  ...extra,
});

beforeEach(() => {
  vi.clearAllMocks();
  prismaMock.repository.count.mockResolvedValue(0);
  prismaMock.repository.findMany.mockResolvedValue([]);
  enableRepoReviews.mockResolvedValue(undefined);
});

describe("syncRepositories", () => {
  it("does nothing until GitHub is connected", async () => {
    prismaMock.user.findUnique.mockResolvedValue({ id: "u1", githubId: null });
    expect((await syncRepositories("u1")).skipped).toBe("not_connected");
    expect(axiosGet).not.toHaveBeenCalled();
  });

  it("respects the automatic reviews switch", async () => {
    prismaMock.user.findUnique.mockResolvedValue({ id: "u1", githubId: "9", autoReviewAll: false });
    expect((await syncRepositories("u1", { force: true })).skipped).toBe("auto_off");
    expect(axiosGet).not.toHaveBeenCalled();
  });

  it("is throttled unless forced", async () => {
    prismaMock.user.findUnique.mockResolvedValue({
      id: "u1",
      githubId: "9",
      autoReviewAll: true,
      lastRepoSyncAt: new Date(),
    });
    expect((await syncRepositories("u1")).skipped).toBe("recent");
    expect(axiosGet).not.toHaveBeenCalled();
  });

  it("turns reviews on for admin repositories only, and never for ones the user turned off", async () => {
    prismaMock.user.findUnique.mockResolvedValue({ id: "u1", githubId: "9", autoReviewAll: true, lastRepoSyncAt: null });
    axiosGet.mockResolvedValue({
      data: [
        repo(1, true), // new: enable
        repo(2, true), // already active: skip
        repo(3, true), // paused by the user: skip
        repo(4, false), // no admin rights: cannot add a webhook
        repo(5, true, { archived: true }), // archived: skip
      ],
    });
    prismaMock.repository.findMany.mockResolvedValue([
      { githubRepoId: "2", webhookId: "h2", reviewsPaused: false },
      { githubRepoId: "3", webhookId: null, reviewsPaused: true },
    ]);
    prismaMock.repository.count.mockResolvedValue(2);

    const result = await syncRepositories("u1");

    expect(enableRepoReviews).toHaveBeenCalledTimes(1);
    expect(enableRepoReviews.mock.calls[0][0]).toMatchObject({ userId: "u1", owner: "me", repo: "r1" });
    expect(result).toMatchObject({ enabled: 1, active: 2, needsAdmin: 1, paused: 1, failed: 0 });
    expect(prismaMock.user.update).toHaveBeenCalled();
  });

  it("counts repositories that could not be set up instead of failing the sync", async () => {
    prismaMock.user.findUnique.mockResolvedValue({ id: "u1", githubId: "9", autoReviewAll: true, lastRepoSyncAt: null });
    axiosGet.mockResolvedValue({ data: [repo(1, true), repo(2, true)] });
    enableRepoReviews.mockResolvedValueOnce(undefined).mockRejectedValueOnce(new Error("boom"));
    const result = await syncRepositories("u1", { force: true });
    expect(result).toMatchObject({ enabled: 1, failed: 1 });
  });
});
