import express, { NextFunction, Request, Response } from "express";
import { checkEnv } from "./config";
import { rateLimit } from "./middleware/rateLimit";
import authRoutes from "./routes/auth";
import accountRoutes from "./routes/account";
import repositoryRoutes from "./routes/repositories";
import reviewRoutes from "./routes/reviews";
import dashboardRoutes from "./routes/dashboard";
import insightRoutes from "./routes/insights";
import repoViewRoutes from "./routes/repoViews";
import systemRoutes from "./routes/system";
import webhookRoutes from "./routes/webhooks";

checkEnv(["DATABASE_URL", "JWT_SECRET", "REDIS_URL"]);

const app = express();
app.disable("x-powered-by");
// Behind a reverse proxy (Render, Fly, nginx) set TRUST_PROXY=1 so rate limits see the real client IP
if (process.env.TRUST_PROXY) app.set("trust proxy", Number(process.env.TRUST_PROXY) || process.env.TRUST_PROXY);

// The API only returns JSON, so a strict policy costs nothing
app.use((req, res, next) => {
  res.setHeader("X-Content-Type-Options", "nosniff");
  res.setHeader("X-Frame-Options", "DENY");
  res.setHeader("Referrer-Policy", "no-referrer");
  res.setHeader("Content-Security-Policy", "default-src 'none'; frame-ancestors 'none'");
  if (req.secure) res.setHeader("Strict-Transport-Security", "max-age=15552000");
  next();
});
const PORT = Number(process.env.PORT ?? 4000);

app.use(
  express.json({
    // GitHub webhook payloads can be bigger than Express's 100kb default
    limit: "5mb",
    verify: (req: any, res, buf) => {
      req.rawBody = buf;
    },
  })
);

// One IP cannot hammer the API. GitHub's webhooks are exempt: they come from shared addresses
// and are protected by their signature instead.
const apiLimiter = rateLimit({ windowMs: 60 * 1000, max: 600 });
app.use((req, res, next) =>
  req.path.startsWith("/api/webhooks") ? next() : apiLimiter(req, res, next)
);

app.get("/health", (req, res) => {
  res.json({ status: "ok" });
});

app.use("/auth", authRoutes);
app.use("/api/repositories", repositoryRoutes);
app.use("/api/reviews", reviewRoutes);
app.use("/api/dashboard", dashboardRoutes);
app.use("/api/system", systemRoutes);
app.use("/api/webhooks", webhookRoutes);
app.use("/api", accountRoutes);
app.use("/api", insightRoutes);
app.use("/api", repoViewRoutes);

// Malformed JSON and other unexpected errors: JSON answer, no stack trace
app.use((err: any, req: Request, res: Response, next: NextFunction) => {
  if (res.headersSent) return next(err);
  if (err?.type === "entity.parse.failed") {
    return res.status(400).json({
      success: false,
      error: { code: "INVALID_INPUT", message: "Request body is not valid JSON" },
    });
  }
  if (err?.type === "entity.too.large") {
    return res.status(413).json({
      success: false,
      error: { code: "PAYLOAD_TOO_LARGE", message: "Request body is too large" },
    });
  }
  console.error("Unhandled error:", err);
  res.status(500).json({
    success: false,
    error: { code: "INTERNAL_ERROR", message: "Something went wrong" },
  });
});

const server = app.listen(PORT, () => {
  console.log(`API running on http://localhost:${PORT}`);
});

// Finish in-flight requests when the host stops or redeploys the service
for (const signal of ["SIGTERM", "SIGINT"] as const) {
  process.on(signal, () => server.close(() => process.exit(0)));
}

// The API runs the review worker in the same process by default, so one command starts
// everything. For a separate worker process (larger deployments) set RUN_WORKER=false
// on the API and run `npm run worker` yourself.
if (process.env.RUN_WORKER !== "false") {
  import("./worker").catch((err) => console.error("Could not start the worker:", err));
}