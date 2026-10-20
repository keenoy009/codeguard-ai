import express from "express";
import authRoutes from "./routes/auth";
import repositoryRoutes from "./routes/repositories";
import reviewRoutes from "./routes/reviews";
import webhookRoutes from "./routes/webhooks";
import { requireAuth, AuthRequest } from "./middleware/requireAuth";

const app = express();
const PORT = 4000;

app.use(
  express.json({
    verify: (req: any, res, buf) => {
      req.rawBody = buf;
    },
  })
);

app.get("/health", (req, res) => {
  res.json({ status: "ok" });
});

app.use("/auth", authRoutes);

app.get("/api/me", requireAuth, (req: AuthRequest, res) => {
  res.json({
    success: true,
    userId: req.userId,
    email: req.email,
  });
});

app.use("/api/repositories", repositoryRoutes);
app.use("/api/reviews", reviewRoutes);
app.use("/api/webhooks", webhookRoutes);

app.listen(PORT, () => {
  console.log(`API running on http://localhost:${PORT}`);
});