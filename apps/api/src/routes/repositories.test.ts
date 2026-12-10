import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import express from "express";
import jwt from "jsonwebtoken";
import type { AddressInfo } from "net";
import type { Server } from "http";

const gh = { get: vi.fn(), post: vi.fn(), patch: vi.fn() };
const axiosDelete = vi.fn();
vi.mock("axios", () => {
  const axios: any = { create: () => gh, delete: axiosDelete, get: vi.fn(), isAxiosError: (e: any) => !!e?.isAxiosError };
  return { default: axios };
});

const prismaMock = {
  user: { findUnique: vi.fn() },
  repository: { findUnique: vi.fn(), findFirst: vi.fn(), upsert: vi.fn(), update: vi.fn(), count: vi.fn().mockResolvedValue(0) },
};
vi.mock("../prisma", () => ({ prisma: prismaMock }));
vi.mock("../githubToken", () => ({
  getValidGithubToken: vi.fn().mockResolvedValue("gh-token"),
  GithubAuthError: class extends Error {},
}));

let server: Server;
let base: string;
const auth = () => ({
  Authorization: `Bearer ${jwt.sign({ userId: "user-1", email: "a@b.c" }, process.env.JWT_SECRET as string)}`,
});

beforeAll(async () => {
  process.env.JWT_SECRET = "test-secret-test-secret";
  process.env.GITHUB_WEBHOOK_SECRET = "server-secret";
  process.env.PUBLIC_API_URL = "https://api.example.com/";
  const { default: router } = await import("./repositories");
  const app = express();
  app.use(express.json());
  app.use("/api/repositories", router);
  server = app.listen(0);
  base = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
});
afterAll(() => server.close());

beforeEach(() => {
  vi.clearAllMocks();
  prismaMock.user.findUnique.mockResolvedValue({ id: "user-1" });
  prismaMock.repository.findUnique.mockResolvedValue(null);
  prismaMock.repository.count.mockResolvedValue(0);
  gh.get.mockImplementation(async (path: string) =>
    path === ""
      ? { data: { id: 42, name: "repo", full_name: "me/repo", owner: { login: "me" }, permissions: { admin: true } } }
      : { data: [] }
  );
});

const enable = (path = "me/repo", headers: Record<string, string> = auth()) =>
  fetch(`${base}/api/repositories/${path}/webhook`, { method: "POST", headers });

describe("POST /api/repositories/:owner/:repo/webhook", () => {
  it("requires login", async () => {
    expect((await enable("me/repo", {})).status).toBe(401);
  });

  it("rejects path-traversal style names", async () => {
    expect((await enable("me/..%2F..")).status).toBe(400);
    expect(gh.get).not.toHaveBeenCalled();
  });

  it("refuses when the user is not an admin of the repo", async () => {
    gh.get.mockResolvedValueOnce({ data: { id: 42, permissions: { admin: false } } });
    const res = await enable();
    expect(res.status).toBe(403);
    expect((await res.json()).error.code).toBe("GITHUB_NO_ADMIN");
    expect(gh.post).not.toHaveBeenCalled();
  });

  it("creates the hook with the server secret and stores its id", async () => {
    gh.post.mockResolvedValue({ data: { id: 777 } });
    const res = await enable();
    expect(res.status).toBe(200);

    const [path, body] = gh.post.mock.calls[0];
    expect(path).toBe("/hooks");
    expect(body.events).toEqual(["pull_request"]);
    expect(body.config).toMatchObject({
      url: "https://api.example.com/api/webhooks/github",
      content_type: "json",
      secret: "server-secret",
    });
    expect(prismaMock.repository.upsert.mock.calls[0][0].create).toMatchObject({
      userId: "user-1",
      githubRepoId: "42",
      webhookId: "777",
    });
  });

  it("re-uses a hook that already points at our endpoint instead of duplicating it", async () => {
    gh.get.mockImplementation(async (path: string) =>
      path === ""
        ? { data: { id: 42, name: "repo", full_name: "me/repo", owner: { login: "me" }, permissions: { admin: true } } }
        : { data: [{ id: 5, config: { url: "https://old.ngrok.app/api/webhooks/github" } }] }
    );
    gh.patch.mockResolvedValue({ data: {} });
    expect((await enable()).status).toBe(200);
    expect(gh.post).not.toHaveBeenCalled();
    expect(gh.patch.mock.calls[0][0]).toBe("/hooks/5");
    expect(gh.patch.mock.calls[0][1].config.url).toBe("https://api.example.com/api/webhooks/github");
  });
});

describe("DELETE /api/repositories/:owner/:repo/webhook", () => {
  it("removes the hook on GitHub and clears the stored id", async () => {
    prismaMock.repository.findFirst.mockResolvedValue({ id: "r1", githubRepoId: "42", owner: "me", name: "repo", webhookId: "777" });
    axiosDelete.mockResolvedValue({});
    const res = await fetch(`${base}/api/repositories/me/repo/webhook`, { method: "DELETE", headers: auth() });
    expect(res.status).toBe(200);
    expect(axiosDelete.mock.calls[0][0]).toContain("/repos/me/repo/hooks/777");
    expect(prismaMock.repository.update).toHaveBeenCalledWith({ where: { id: "r1" }, data: { webhookId: null } });
  });

  it("keeps the GitHub hook when another user still uses it", async () => {
    prismaMock.repository.findFirst.mockResolvedValue({ id: "r1", githubRepoId: "42", owner: "me", name: "repo", webhookId: "777" });
    prismaMock.repository.count.mockResolvedValue(1);
    const res = await fetch(`${base}/api/repositories/me/repo/webhook`, { method: "DELETE", headers: auth() });
    expect(res.status).toBe(200);
    expect(axiosDelete).not.toHaveBeenCalled();
    expect(prismaMock.repository.update).toHaveBeenCalledWith({ where: { id: "r1" }, data: { webhookId: null } });
  });

  it("only looks at the logged-in user's repository", async () => {
    prismaMock.repository.findFirst.mockResolvedValue(null);
    await fetch(`${base}/api/repositories/me/repo/webhook`, { method: "DELETE", headers: auth() });
    expect(prismaMock.repository.findFirst.mock.calls[0][0].where).toMatchObject({ userId: "user-1" });
    expect(axiosDelete).not.toHaveBeenCalled();
  });
});
