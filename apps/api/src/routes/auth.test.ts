import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import express from "express";
import type { AddressInfo } from "net";
import type { Server } from "http";

const prismaMock = {
  user: { findUnique: vi.fn(), update: vi.fn() },
  passwordReset: { deleteMany: vi.fn(), create: vi.fn(), findUnique: vi.fn(), updateMany: vi.fn() },
  $transaction: vi.fn(),
};
const sendEmail = vi.fn().mockResolvedValue(undefined);
vi.mock("../prisma", () => ({ prisma: prismaMock }));
vi.mock("../lib/email", () => ({ sendEmail }));
vi.mock("../githubToken", () => ({ getValidGithubToken: vi.fn(), GithubAuthError: class extends Error {} }));

let server: Server;
let base: string;

beforeAll(async () => {
  process.env.JWT_SECRET = "test-secret-test-secret";
  process.env.FRONTEND_URL = "https://app.example.com";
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
  sendEmail.mockResolvedValue(undefined);
});

const post = (path: string, body: unknown) =>
  fetch(`${base}/auth/${path}`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body),
  });

describe("POST /auth/forgot-password", () => {
  it("answers the same and sends nothing for an unknown email", async () => {
    prismaMock.user.findUnique.mockResolvedValue(null);
    const res = await post("forgot-password", { email: "nobody@example.com" });
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ success: true });
    expect(sendEmail).not.toHaveBeenCalled();
    expect(prismaMock.passwordReset.create).not.toHaveBeenCalled();
  });

  it("emails a link whose token is stored only as a hash", async () => {
    prismaMock.user.findUnique.mockResolvedValue({ id: "u1", email: "me@example.com", name: "Me" });
    const res = await post("forgot-password", { email: "me@example.com" });
    expect(res.status).toBe(200);

    const stored = prismaMock.passwordReset.create.mock.calls[0][0].data;
    const [to, , text] = sendEmail.mock.calls[0];
    expect(to).toBe("me@example.com");
    const token = /token=([a-f0-9]+)/.exec(text)?.[1] as string;
    expect(token).toBeTruthy();
    expect(text).toContain("https://app.example.com/reset-password?token=");
    expect(stored.tokenHash).not.toBe(token);
    expect(prismaMock.passwordReset.deleteMany).toHaveBeenCalled();
  });
});

describe("POST /auth/reset-password", () => {
  const token = "a".repeat(64);

  it("rejects an unknown token", async () => {
    prismaMock.passwordReset.findUnique.mockResolvedValue(null);
    const res = await post("reset-password", { token, password: "NewPassword1!" });
    expect(res.status).toBe(400);
    expect((await res.json()).error.code).toBe("INVALID_TOKEN");
  });

  it("rejects an expired or already used token", async () => {
    prismaMock.passwordReset.findUnique.mockResolvedValue({
      userId: "u1",
      usedAt: null,
      expiresAt: new Date(Date.now() - 1000),
    });
    expect((await post("reset-password", { token, password: "NewPassword1!" })).status).toBe(400);
    prismaMock.passwordReset.findUnique.mockResolvedValue({
      userId: "u1",
      usedAt: new Date(),
      expiresAt: new Date(Date.now() + 60000),
    });
    expect((await post("reset-password", { token, password: "NewPassword1!" })).status).toBe(400);
    expect(prismaMock.$transaction).not.toHaveBeenCalled();
  });

  it("rejects a weak new password", async () => {
    const res = await post("reset-password", { token, password: "short" });
    expect(res.status).toBe(400);
  });

  it("sets the new password and uses up the token", async () => {
    prismaMock.passwordReset.findUnique.mockResolvedValue({
      userId: "u1",
      usedAt: null,
      expiresAt: new Date(Date.now() + 60000),
    });
    prismaMock.$transaction.mockResolvedValue([]);
    const res = await post("reset-password", { token, password: "NewPassword1!" });
    expect(res.status).toBe(200);
    expect(prismaMock.$transaction).toHaveBeenCalledTimes(1);
    const userUpdate = prismaMock.user.update.mock.calls[0][0];
    expect(userUpdate.where).toEqual({ id: "u1" });
    expect(userUpdate.data.passwordHash).toMatch(/^\$2[aby]\$/);
  });
});
