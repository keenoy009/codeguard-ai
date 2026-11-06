import { describe, expect, it, vi } from "vitest";
import { rateLimit } from "./rateLimit";

function run(limiter: ReturnType<typeof rateLimit>, ip = "1.1.1.1") {
  const res: any = { statusCode: 200, headers: {} as Record<string, unknown> };
  res.setHeader = (k: string, v: unknown) => (res.headers[k] = v);
  res.status = (c: number) => ((res.statusCode = c), res);
  res.json = () => res;
  const next = vi.fn();
  limiter({ ip } as any, res, next);
  return { res, next };
}

describe("rateLimit", () => {
  it("allows up to max requests then answers 429", () => {
    const limiter = rateLimit({ windowMs: 60_000, max: 2 });
    expect(run(limiter).next).toHaveBeenCalled();
    expect(run(limiter).next).toHaveBeenCalled();
    const blocked = run(limiter);
    expect(blocked.next).not.toHaveBeenCalled();
    expect(blocked.res.statusCode).toBe(429);
    expect(blocked.res.headers["Retry-After"]).toBeGreaterThan(0);
  });

  it("counts each client separately", () => {
    const limiter = rateLimit({ windowMs: 60_000, max: 1 });
    run(limiter, "a");
    expect(run(limiter, "b").next).toHaveBeenCalled();
  });
});
