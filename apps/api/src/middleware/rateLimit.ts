import { Request, Response, NextFunction } from "express";

// Small in-memory fixed-window limiter. Enough to slow down password guessing on a single
// instance; behind several instances, move the counters to Redis.
export function rateLimit(opts: { windowMs: number; max: number; key?: (req: Request) => string }) {
  const hits = new Map<string, { count: number; resetAt: number }>();

  setInterval(() => {
    const now = Date.now();
    for (const [k, v] of hits) if (v.resetAt <= now) hits.delete(k);
  }, opts.windowMs).unref();

  return (req: Request, res: Response, next: NextFunction) => {
    const id = opts.key ? opts.key(req) : (req.ip ?? "unknown");
    const now = Date.now();
    let entry = hits.get(id);
    if (!entry || entry.resetAt <= now) {
      entry = { count: 0, resetAt: now + opts.windowMs };
      hits.set(id, entry);
    }
    entry.count += 1;

    if (entry.count > opts.max) {
      res.setHeader("Retry-After", Math.ceil((entry.resetAt - now) / 1000));
      return res.status(429).json({
        success: false,
        error: { code: "RATE_LIMITED", message: "Too many attempts, please try again later" },
      });
    }
    next();
  };
}
