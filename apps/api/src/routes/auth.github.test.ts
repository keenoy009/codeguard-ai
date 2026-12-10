import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import express from "express";
import jwt from "jsonwebtoken";
import type { AddressInfo } from "net";
import type { Server } from "http";

const prismaMock = {
  user: { findUnique: vi.fn(), update: vi.fn(), create: vi.fn() },
};
const axiosPost = vi.fn();
const axiosGet = vi.fn();
const syncInBackground = vi.fn();
vi.mock("../prisma", () => ({ prisma: prismaMock }));
vi.mock("axios", () => ({ default: { post: axiosPost, get: axiosGet } }));
vi.mock("../lib/repoSync", () => ({ syncInBackground, isSyncing: vi.fn().mockReturnValue(false) }));
vi.mock("../lib/email", () => ({ sendEmail: vi.fn() }));
vi.mock("../githubToken", () => ({ getValidGithubToken: vi.fn(), GithubAuthError: class extends Error {} }));

const SECRET = "test-secret-test-secret";
let server: Server;
let base: string;

beforeAll(async () => {
  process.env.JWT_SECRET = SECRET;
  process.env.FRONTEND_URL = "https://app.example.com";
  process.env.GITHUB_CLIENT_ID = "client-id";
  process.env.GITHUB_CLIENT_SECRET = "client-secret";
  const { default: router } = await import("./auth");
  const app = express();
  app.use(express.json());
  app.use("/auth", router);
  server = app.listen(0);
  base = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
});
afterAll(() => server.close());

beforeEach(() => {
  vi.clearAllMocks();
  axiosPost.mockResolvedValue({ data: { access_token: "gho_abc", expires_in: 28800, refresh_token: "ghr_x" } });
  axiosGet.mockImplementation(async (url: string) =>
    url.endsWith("/user/emails")
      ? { data: [{ email: "Dev@Example.com", primary: true, verified: true }] }
      : { data: { id: 555, login: "devuser", name: "Dev User" } }
  );
  prismaMock.user.update.mockImplementation(async ({ where, data }) => ({ id: where.id, email: "dev@example.com", ...data }));
});

const loginState = (nonce: string) => jwt.sign({ mode: "login", nonce }, SECRET, { expiresIn: "10m" });

function callback(state: string, cookie?: string) {
  return fetch(`${base}/auth/github/callback?code=abc&state=${encodeURIComponent(state)}`, {
    redirect: "manual",
    headers: cookie ? { Cookie: cookie } : {},
  });
}

describe("GET /auth/github/login", () => {
  it("sets a nonce cookie and sends the browser to GitHub with a matching state", async () => {
    const res = await fetch(`${base}/auth/github/login`, { redirect: "manual" });
    expect(res.status).toBe(302);
    const cookie = res.headers.get("set-cookie") ?? "";
    expect(cookie).toMatch(/cg_oauth_nonce=[a-f0-9]{32}/);
    expect(cookie).toMatch(/HttpOnly/);
    const location = new URL(res.headers.get("location") as string);
    expect(location.host).toBe("github.com");
    expect(location.searchParams.get("scope")).toBe("repo user:email");
    const state = jwt.verify(location.searchParams.get("state") as string, SECRET) as any;
    expect(state.mode).toBe("login");
    expect(cookie).toContain(state.nonce);
  });
});

describe("GitHub sign-in callback", () => {
  it("rejects a callback whose nonce does not match this browser (login CSRF)", async () => {
    const res = await callback(loginState("a".repeat(32)), `cg_oauth_nonce=${"b".repeat(32)}`);
    expect(res.headers.get("location")).toBe("https://app.example.com/login?error=github_expired");
    expect(axiosPost).not.toHaveBeenCalled();
  });

  it("rejects a callback without the nonce cookie", async () => {
    const res = await callback(loginState("a".repeat(32)));
    expect(res.headers.get("location")).toBe("https://app.example.com/login?error=github_expired");
  });

  it("says so when GitHub refuses the server's client secret", async () => {
    const nonce = "9".repeat(32);
    axiosPost.mockResolvedValue({ data: { error: "incorrect_client_credentials" } });
    const res = await callback(loginState(nonce), `cg_oauth_nonce=${nonce}`);
    expect(res.headers.get("location")).toBe("https://app.example.com/login?error=github_config");
  });

  it("handles the user pressing Cancel on GitHub", async () => {
    const nonce = "8".repeat(32);
    const res = await fetch(
      `${base}/auth/github/callback?error=access_denied&state=${encodeURIComponent(loginState(nonce))}`,
      { redirect: "manual", headers: { Cookie: `cg_oauth_nonce=${nonce}` } }
    );
    expect(res.headers.get("location")).toBe("https://app.example.com/login?error=github_denied");
  });

  it("creates an account from the verified GitHub email and starts automatic reviews", async () => {
    const nonce = "c".repeat(32);
    prismaMock.user.findUnique.mockResolvedValue(null);
    prismaMock.user.create.mockResolvedValue({ id: "new-user", email: "dev@example.com" });

    const res = await callback(loginState(nonce), `cg_oauth_nonce=${nonce}`);
    const location = res.headers.get("location") as string;

    expect(location.startsWith("https://app.example.com/auth/callback#token=")).toBe(true);
    expect(location.endsWith("&new=1")).toBe(true);
    const session = jwt.verify(/token=([^&]+)/.exec(location)?.[1] as string, SECRET) as any;
    expect(session.userId).toBe("new-user");

    const created = prismaMock.user.create.mock.calls[0][0].data;
    expect(created).toMatchObject({ email: "dev@example.com", hasPassword: false, name: "Dev User" });
    const saved = prismaMock.user.update.mock.calls[0][0].data;
    expect(saved.githubId).toBe("555");
    expect(saved.githubAccessToken).not.toBe("gho_abc"); // stored encrypted
    expect(syncInBackground).toHaveBeenCalledWith("new-user");
  });

  it("signs in an existing account linked to the same GitHub user", async () => {
    const nonce = "d".repeat(32);
    prismaMock.user.findUnique.mockResolvedValueOnce({ id: "linked", email: "dev@example.com", githubId: "555" });
    const res = await callback(loginState(nonce), `cg_oauth_nonce=${nonce}`);
    expect(res.headers.get("location")).toMatch(/^https:\/\/app\.example\.com\/auth\/callback#token=[^&]+$/);
    expect(prismaMock.user.create).not.toHaveBeenCalled();
  });

  it("refuses to take over an email that is linked to another GitHub user", async () => {
    const nonce = "e".repeat(32);
    prismaMock.user.findUnique
      .mockResolvedValueOnce(null) // by githubId
      .mockResolvedValueOnce({ id: "other", email: "dev@example.com", githubId: "999" }); // by email
    const res = await callback(loginState(nonce), `cg_oauth_nonce=${nonce}`);
    expect(res.headers.get("location")).toBe("https://app.example.com/login?error=github_other_account");
    expect(prismaMock.user.update).not.toHaveBeenCalled();
  });

  it("asks for a verified email when GitHub has none", async () => {
    const nonce = "f".repeat(32);
    prismaMock.user.findUnique.mockResolvedValue(null);
    axiosGet.mockImplementation(async (url: string) =>
      url.endsWith("/user/emails")
        ? { data: [{ email: "x@y.z", primary: true, verified: false }] }
        : { data: { id: 555, login: "devuser" } }
    );
    const res = await callback(loginState(nonce), `cg_oauth_nonce=${nonce}`);
    expect(res.headers.get("location")).toBe("https://app.example.com/login?error=github_email");
  });
});

describe("GitHub connect callback (from Settings)", () => {
  it("links GitHub to the signed-in user and turns on reviews", async () => {
    const state = jwt.sign({ mode: "connect", userId: "u1" }, SECRET, { expiresIn: "10m" });
    const res = await callback(state);
    expect(res.headers.get("location")).toBe("https://app.example.com/settings?github=connected");
    expect(prismaMock.user.update.mock.calls[0][0].where).toEqual({ id: "u1" });
    expect(syncInBackground).toHaveBeenCalledWith("u1");
  });

  it("reports a server configuration problem from Settings too", async () => {
    axiosPost.mockResolvedValue({ data: { error: "incorrect_client_credentials" } });
    const state = jwt.sign({ mode: "connect", userId: "u1" }, SECRET, { expiresIn: "10m" });
    const res = await callback(state);
    expect(res.headers.get("location")).toBe("https://app.example.com/settings?github=config");
  });

  it("still accepts states made before sign-in existed", async () => {
    const state = jwt.sign({ userId: "u2" }, SECRET, { expiresIn: "10m" });
    const res = await callback(state);
    expect(res.headers.get("location")).toBe("https://app.example.com/settings?github=connected");
  });
});
