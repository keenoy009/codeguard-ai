import { Router, Response } from "express";
import bcrypt from "bcrypt";
import { z } from "zod";
import { prisma } from "../prisma";
import { requireAuth, AuthRequest } from "../middleware/requireAuth";
import { getValidGithubToken } from "../githubToken";
import { releaseWebhook } from "../lib/webhookSetup";
import { syncInBackground } from "../lib/repoSync";
import { dailyLimit, reviewsInLast24h } from "../lib/quota";

const router = Router();

const profileSchema = z
  .object({
    name: z.string().trim().min(1, "Please enter your name").max(80, "Name is too long").optional(),
    commentOnPrs: z.boolean().optional(),
    autoReviewAll: z.boolean().optional(),
  })
  .refine(
    (v) => v.name !== undefined || v.commentOnPrs !== undefined || v.autoReviewAll !== undefined,
    "Nothing to update"
  );

const passwordSchema = z.object({
  // Optional only for accounts made with "Continue with GitHub" that never had a password
  currentPassword: z.string().max(72, "Password is too long").optional().default(""),
  newPassword: z
    .string()
    .min(8, "New password must be at least 8 characters")
    .max(72, "New password must be at most 72 characters"),
});

const deleteSchema = z.object({
  password: z.string().max(72, "Password is too long").optional().default(""),
  // Accounts without a password confirm by typing their email instead
  confirmEmail: z.string().max(254).optional().default(""),
});

function userIdOrFail(req: AuthRequest, res: Response): string | null {
  // Prisma ignores a filter whose value is undefined, so we refuse to continue without an id
  if (!req.userId) {
    res.status(401).json({
      success: false,
      error: { code: "UNAUTHORIZED", message: "Not logged in" },
    });
    return null;
  }
  return req.userId;
}

function invalid(res: Response, message: string) {
  return res.status(400).json({ success: false, error: { code: "INVALID_INPUT", message } });
}

// 400, not 401: a wrong password here must not log the user out of the app
function wrongPassword(res: Response, message: string) {
  return res.status(400).json({ success: false, error: { code: "WRONG_PASSWORD", message } });
}

function serverError(res: Response, label: string, err: unknown) {
  console.error(`Failed to ${label}:`, err);
  res.status(500).json({
    success: false,
    error: { code: "INTERNAL_ERROR", message: `Could not ${label}` },
  });
}

router.get("/me", requireAuth, async (req: AuthRequest, res) => {
  const userId = userIdOrFail(req, res);
  if (!userId) return;

  try {
    const user = await prisma.user.findUnique({
      where: { id: userId },
      select: {
        id: true,
        email: true,
        name: true,
        createdAt: true,
        githubId: true,
        githubLogin: true,
        commentOnPrs: true,
        autoReviewAll: true,
        hasPassword: true,
      },
    });

    if (!user) {
      return res.status(401).json({
        success: false,
        error: { code: "UNAUTHORIZED", message: "Not logged in" },
      });
    }

    res.json({
      success: true,
      id: user.id,
      email: user.email,
      name: user.name,
      createdAt: user.createdAt,
      githubConnected: user.githubId !== null,
      githubLogin: user.githubLogin,
      commentOnPrs: user.commentOnPrs,
      autoReviewAll: user.autoReviewAll,
      hasPassword: user.hasPassword,
      usage: { used: await reviewsInLast24h(user.id), limit: dailyLimit() },
    });
  } catch (err) {
    serverError(res, "load your profile", err);
  }
});

router.patch("/me", requireAuth, async (req: AuthRequest, res) => {
  const userId = userIdOrFail(req, res);
  if (!userId) return;

  const parsed = profileSchema.safeParse(req.body);
  if (!parsed.success) return invalid(res, parsed.error.issues[0]?.message ?? "Invalid input");

  try {
    const user = await prisma.user.update({
      where: { id: userId },
      data: parsed.data,
      select: { name: true, commentOnPrs: true, autoReviewAll: true },
    });
    // Turning automatic reviews on applies it right away
    if (parsed.data.autoReviewAll === true) syncInBackground(userId);
    res.json({
      success: true,
      name: user.name,
      commentOnPrs: user.commentOnPrs,
      autoReviewAll: user.autoReviewAll,
    });
  } catch (err) {
    serverError(res, "update your profile", err);
  }
});

router.post("/me/password", requireAuth, async (req: AuthRequest, res) => {
  const userId = userIdOrFail(req, res);
  if (!userId) return;

  const parsed = passwordSchema.safeParse(req.body);
  if (!parsed.success) return invalid(res, parsed.error.issues[0]?.message ?? "Invalid input");

  const { currentPassword, newPassword } = parsed.data;

  if (currentPassword && currentPassword === newPassword) {
    return invalid(res, "New password must be different from the current one");
  }

  try {
    const user = await prisma.user.findUnique({ where: { id: userId } });
    if (!user) {
      return res.status(401).json({
        success: false,
        error: { code: "UNAUTHORIZED", message: "Not logged in" },
      });
    }

    if (user.hasPassword) {
      if (!currentPassword) return invalid(res, "Enter your current password");
      const matches = await bcrypt.compare(currentPassword, user.passwordHash);
      if (!matches) return wrongPassword(res, "Current password is incorrect");
    }

    const passwordHash = await bcrypt.hash(newPassword, 10);
    await prisma.user.update({ where: { id: userId }, data: { passwordHash, hasPassword: true } });

    res.json({ success: true });
  } catch (err) {
    serverError(res, "change your password", err);
  }
});

// Everything CodeGuard stores about you. Tokens and password hashes are never included.
router.get("/me/export", requireAuth, async (req: AuthRequest, res) => {
  const userId = userIdOrFail(req, res);
  if (!userId) return;

  try {
    const user = await prisma.user.findUnique({
      where: { id: userId },
      select: {
        id: true,
        email: true,
        name: true,
        createdAt: true,
        repositories: {
          select: {
            fullName: true,
            pullRequests: {
              select: {
                number: true,
                title: true,
                author: true,
                reviews: {
                  select: {
                    id: true,
                    status: true,
                    score: true,
                    summary: true,
                    securityScore: true,
                    qualityScore: true,
                    performanceScore: true,
                    maintainabilityScore: true,
                    createdAt: true,
                    completedAt: true,
                    findings: {
                      select: {
                        severity: true,
                        category: true,
                        title: true,
                        file: true,
                        line: true,
                        description: true,
                        recommendation: true,
                        suggestedFix: true,
                      },
                    },
                  },
                },
              },
            },
          },
        },
      },
    });

    res.json({ success: true, export: { exportedAt: new Date().toISOString(), account: user } });
  } catch (err) {
    serverError(res, "export your data", err);
  }
});

// Deletes the account and, through cascading deletes, all repos, PRs, reviews and findings
router.delete("/me", requireAuth, async (req: AuthRequest, res) => {
  const userId = userIdOrFail(req, res);
  if (!userId) return;

  const parsed = deleteSchema.safeParse(req.body);
  if (!parsed.success) return invalid(res, parsed.error.issues[0]?.message ?? "Invalid input");

  try {
    const user = await prisma.user.findUnique({ where: { id: userId } });
    if (!user) {
      return res.status(401).json({
        success: false,
        error: { code: "UNAUTHORIZED", message: "Not logged in" },
      });
    }

    if (user.hasPassword) {
      const matches = await bcrypt.compare(parsed.data.password, user.passwordHash);
      if (!matches) return wrongPassword(res, "Password is incorrect");
    } else if (parsed.data.confirmEmail.trim().toLowerCase() !== user.email) {
      return invalid(res, "Type your email address to confirm");
    }

    // Best effort: take our webhooks off GitHub so it stops sending events for this account
    try {
      const repos = await prisma.repository.findMany({ where: { userId, webhookId: { not: null } } });
      if (repos.length > 0) {
        const token = await getValidGithubToken(user);
        for (const repo of repos) await releaseWebhook(repo, token).catch(() => {});
      }
    } catch {
      // GitHub not connected or token expired: the webhooks are simply left behind
    }

    await prisma.user.delete({ where: { id: userId } });
    res.json({ success: true });
  } catch (err) {
    serverError(res, "delete your account", err);
  }
});

export default router;