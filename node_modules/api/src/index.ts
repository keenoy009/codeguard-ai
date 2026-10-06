import express from "express";
import authRoutes from "./routes/auth";
import { requireAuth, AuthRequest } from "./middleware/requireAuth";
import repositoryRoutes from "./routes/repositories";
import webhookRoutes from "./routes/webhooks";

const app = express();
const PORT = 4000;

app.use(
  express.json({
    verify: (req: any, res, buf) => {
      req.rawBody = buf;
    },
  })
);

app.use("/api/webhooks", webhookRoutes);

app.get("/health", (req, res) => {
  res.json({ status: "ok" });
});

app.use("/auth", authRoutes);

app.use("/api/repositories", repositoryRoutes);

app.get("/api/me", requireAuth, (req: AuthRequest, res) => {
  res.json({
    success: true,
    userId: req.userId,
    email: req.email,
  });
});

app.listen(PORT, () => {
  console.log(`API running on http://localhost:${PORT}`);
});