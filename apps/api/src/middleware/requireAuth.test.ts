import jwt from "jsonwebtoken";
import { beforeAll, describe, expect, it, vi } from "vitest";
import { requireAuth } from "./requireAuth";

const SECRET = "test-jwt-secret";

beforeAll(() => {
  process.env.JWT_SECRET = SECRET;
});

function mockRes() {
  const res: any = {};
  res.status = vi.fn().mockReturnValue(res);
  res.json = vi.fn().mockReturnValue(res);
  return res;
}

function run(authorization?: string) {
  const req: any = { headers: authorization ? { authorization } : {} };
  const res = mockRes();
  const next = vi.fn();
  requireAuth(req, res, next);
  return { req, res, next };
}

describe("requireAuth", () => {
  it("rejects a request with no Authorization header", () => {
    const { res, next } = run();
    expect(res.status).toHaveBeenCalledWith(401);
    expect(res.json.mock.calls[0][0].error.code).toBe("UNAUTHORIZED");
    expect(next).not.toHaveBeenCalled();
  });

  it("rejects a header that is not in 'Bearer <token>' form", () => {
    const { res, next } = run("Token abc");
    expect(res.status).toHaveBeenCalledWith(401);
    expect(next).not.toHaveBeenCalled();
  });

  it("rejects a token that is not a real JWT", () => {
    const { res, next } = run("Bearer not-a-real-token");
    expect(res.status).toHaveBeenCalledWith(401);
    expect(res.json.mock.calls[0][0].error.code).toBe("INVALID_TOKEN");
    expect(next).not.toHaveBeenCalled();
  });

  it("rejects a token signed with a different secret", () => {
    const token = jwt.sign({ userId: "u1", email: "a@b.com" }, "some-other-secret");
    const { res, next } = run(`Bearer ${token}`);
    expect(res.status).toHaveBeenCalledWith(401);
    expect(next).not.toHaveBeenCalled();
  });

  it("rejects an expired token", () => {
    const token = jwt.sign({ userId: "u1", email: "a@b.com" }, SECRET, { expiresIn: -10 });
    const { res, next } = run(`Bearer ${token}`);
    expect(res.status).toHaveBeenCalledWith(401);
    expect(next).not.toHaveBeenCalled();
  });

  it("lets a valid token through and attaches the user", () => {
    const token = jwt.sign({ userId: "u1", email: "a@b.com" }, SECRET, { expiresIn: "1h" });
    const { req, res, next } = run(`Bearer ${token}`);
    expect(next).toHaveBeenCalledTimes(1);
    expect(res.status).not.toHaveBeenCalled();
    expect(req.userId).toBe("u1");
    expect(req.email).toBe("a@b.com");
  });
});