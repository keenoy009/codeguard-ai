import express from "express";
import authRoutes from "./routes/auth";
import accountRoutes from "./routes/account";
import repositoryRoutes from "./routes/repositories";
import reviewRoutes from "./routes/reviews";
import dashboardRoutes from "./routes/dashboard";
import insightRoutes from "./routes/insights";
import repoViewRoutes from "./routes/repoViews";
import systemRoutes from "./routes/system";
import webhookRoutes from "./routes/webhooks";

const app = express();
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

app.listen(PORT, () => {
  console.log(`API running on http://localhost:${PORT}`);
});

// Free hosting has no separate worker service, so the API can run the worker too.
// Locally you keep running the worker in its own terminal and leave this unset.
if (process.env.RUN_WORKER === "true") {
  import("./worker").catch((err) => console.error("Could not start the worker:", err));
}