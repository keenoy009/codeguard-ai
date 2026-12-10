import { Router, Response } from "express";
import bcrypt from "bcrypt";
import jwt from "jsonwebtoken";
import axios from "axios";
import { z } from "zod";
import { prisma } from "../prisma";
import { requireAuth, AuthRequest } from "../middleware/requireAuth";
import { encryptSecret } from "../lib/crypto";
import { rateLimit } from "../middleware/rateLimit";
import { sendEmail } from "../lib/email";
import { newResetToken, hashToken } from "../lib/passwordReset";
import { getValidGithubToken, GithubAuthError } from "../githubToken";
import { frontendUrl, githubCallbackUrl } from "../lib/urls";

const router = Router();

// Slow down password guessing and mass sign-ups
const authLimiter = rateLimit({ windowMs: 15 * 60 * 1000, max: 20 });
const forgotLimiter = rateLimit({ windowMs: 60 * 60 * 1000, max: 5 });
const resetLimiter = rateLimit({ windowMs: 60 * 60 * 1000, max: 10 });

const emailField = z
  .string()
  .trim()
  .toLowerCase()
  .email("Enter a valid email address")
  .max(254, "Email is too long");

const registerSchema = z.object({
  name: z.string().trim().min(1, "Please enter your name").max(80, "Name is too long"),
  email: emailField,
  password: z
    .string()
    .min(8, "Password must be at least 8 characters")
    .max(72, "Password must be at most 72 characters"),
});

const loginSchema = z.object({
  email: emailField,
  password: z.string().min(1, "Enter your password").max(72, "Invalid email or password"),
});

function invalid(res: Response, message: string) {
  return res.status(400).json({
    success: false,
    error: { code: "INVALID_INPUT", message },
  });
}

function unauthorized(res: Response) {
  return res.status(401).json({
    success: false,
    error: { code: "UNAUTHORIZED", message: "Not logged in" },
  });
}

function buildAuthorizeUrl(userId: string | undefined): string {
  const state = jwt.sign({ userId }, process.env.JWT_SECRET as string, {
    expiresIn: "10m",
  });

  const params = new URLSearchParams({
    client_id: process.env.GITHUB_CLIENT_ID as string,
    redirect_uri: githubCallbackUrl(),
    scope: "repo",
    state,
  });

  return `https://github.com/login/oauth/authorize?${params.toString()}`;
}

function settingsRedirect(res: Response, result: string) {
  res.redirect(`${frontendUrl()}/settings?github=${result}`);
}

router.post("/register", authLimiter, async (req, res) => {
  const parsed = registerSchema.safeParse(req.body);
  if (!parsed.success) {
    return invalid(res, parsed.error.issues[0]?.message ?? "Invalid input");
  }

  const { name, email, password } = parsed.data;

  try {
    const existingUser = await prisma.user.findUnique({ where: { email } });
    if (existingUser) {
      return res.status(409).json({
        success: false,
        error: { code: "EMAIL_TAKEN", message: "An account with this email already exists" },
      });
    }

    const passwordHash = await bcrypt.hash(password, 10);

    const user = await prisma.user.create({
      data: { name, email, passwordHash },
    });

    res.status(201).json({
      success: true,
      user: { id: user.id, email: user.email, name: user.name },
    });
  } catch (err) {
    // P2002 = two sign-ups with the same email raced each other
    if ((err as { code?: string }).code === "P2002") {
      return res.status(409).json({
        success: false,
        error: { code: "EMAIL_TAKEN", message: "An account with this email already exists" },
      });
    }
    console.error("Registration failed:", err);
    res.status(500).json({
      success: false,
      error: { code: "INTERNAL_ERROR", message: "Could not create the account" },
    });
  }
});

router.post("/login", authLimiter, async (req, res) => {
  const parsed = loginSchema.safeParse(req.body);
  if (!parsed.success) {
    return invalid(res, parsed.error.issues[0]?.message ?? "Invalid input");
  }

  const { email, password } = parsed.data;

  try {
    const user = await prisma.user.findUnique({ where: { email } });
    if (!user) {
      return res.status(401).json({
        success: false,
        error: { code: "INVALID_CREDENTIALS", message: "Invalid email or password" },
      });
    }

    const passwordMatches = await bcrypt.compare(password, user.passwordHash);
    if (!passwordMatches) {
      return res.status(401).json({
        success: false,
        error: { code: "INVALID_CREDENTIALS", message: "Invalid email or password" },
      });
    }

    const token = jwt.sign(
      { userId: user.id, email: user.email },
      process.env.JWT_SECRET as string,
      { expiresIn: "1h" }
    );

    res.json({
      success: true,
      token,
      user: { id: user.id, email: user.email, name: user.name },
    });
  } catch (err) {
    console.error("Login failed:", err);
    res.status(500).json({
      success: false,
      error: { code: "INTERNAL_ERROR", message: "Could not log in" },
    });
  }
});

const forgotSchema = z.object({ email: emailField });

const resetSchema = z.object({
  token: z.string().min(20).max(200),
  password: z
    .string()
    .min(8, "Password must be at least 8 characters")
    .max(72, "Password must be at most 72 characters"),
});

// Always answers the same way, so nobody can use this form to find out who has an account
router.post("/forgot-password", forgotLimiter, async (req, res) => {
  const parsed = forgotSchema.safeParse(req.body);
  if (!parsed.success) return invalid(res, parsed.error.issues[0]?.message ?? "Invalid input");

  try {
    const user = await prisma.user.findUnique({ where: { email: parsed.data.email } });

    if (user) {
      const { token, tokenHash, expiresAt } = newResetToken();
      // Only the newest link works
      await prisma.passwordReset.deleteMany({ where: { userId: user.id, usedAt: null } });
      await prisma.passwordReset.create({ data: { userId: user.id, tokenHash, expiresAt } });

      const link = `${frontendUrl()}/reset-password?token=${token}`;
      // Not awaited: the response time must not reveal whether the account exists
      sendEmail(
        user.email,
        "Reset your CodeGuard AI password",
        `Hi${user.name ? " " + user.name : ""},\n\nUse this link to choose a new password. It works once and expires in 1 hour:\n\n${link}\n\nIf you did not ask for this, you can ignore this email.`
      ).catch((err) => console.error("Could not send reset email:", err instanceof Error ? err.message : err));
    }
  } catch (err) {
    console.error("Forgot password failed:", err);
  }

  res.json({ success: true });
});

router.post("/reset-password", resetLimiter, async (req, res) => {
  const parsed = resetSchema.safeParse(req.body);
  if (!parsed.success) return invalid(res, parsed.error.issues[0]?.message ?? "Invalid input");

  try {
    const record = await prisma.passwordReset.findUnique({
      where: { tokenHash: hashToken(parsed.data.token) },
    });

    if (!record || record.usedAt || record.expiresAt.getTime() < Date.now()) {
      return res.status(400).json({
        success: false,
        error: { code: "INVALID_TOKEN", message: "This reset link is invalid or has expired" },
      });
    }

    const passwordHash = await bcrypt.hash(parsed.data.password, 10);
    await prisma.$transaction([
      prisma.user.update({ where: { id: record.userId }, data: { passwordHash } }),
      prisma.passwordReset.updateMany({
        where: { userId: record.userId, usedAt: null },
        data: { usedAt: new Date() },
      }),
    ]);

    res.json({ success: true });
  } catch (err) {
    console.error("Reset password failed:", err);
    res.status(500).json({
      success: false,
      error: { code: "INTERNAL_ERROR", message: "Could not reset the password" },
    });
  }
});

// Used from curl: redirects straight to GitHub
router.get("/github", requireAuth, (req: AuthRequest, res) => {
  res.redirect(buildAuthorizeUrl(req.userId));
});

// Used by the Settings page: returns the GitHub link so the page can open it
router.get("/github/url", requireAuth, (req: AuthRequest, res) => {
  res.json({ success: true, url: buildAuthorizeUrl(req.userId) });
});

router.get("/github/status", requireAuth, async (req: AuthRequest, res) => {
  if (!req.userId) return unauthorized(res);

  try {
    const user = await prisma.user.findUnique({ where: { id: req.userId } });

    if (!user) return unauthorized(res);

    if (!user.githubId) {
      return res.json({
        success: true,
        connected: false,
        login: null,
        avatarUrl: null,
        needsReconnect: false,
      });
    }

    try {
      const token = await getValidGithubToken(user);
      const { data } = await axios.get("https://api.github.com/user", {
        headers: { Authorization: `Bearer ${token}` },
      });
      return res.json({
        success: true,
        connected: true,
        login: data.login as string,
        avatarUrl: (data.avatar_url ?? null) as string | null,
        needsReconnect: false,
      });
    } catch (err) {
      const needsReconnect =
        err instanceof GithubAuthError ||
        (axios.isAxiosError(err) && err.response?.status === 401);
      return res.json({
        success: true,
        connected: true,
        login: null,
        avatarUrl: null,
        needsReconnect,
      });
    }
  } catch {
    res.status(500).json({
      success: false,
      error: { code: "INTERNAL_ERROR", message: "Could not check the GitHub connection" },
    });
  }
});

// Forget the GitHub connection. Reviews pause until GitHub is connected again.
router.delete("/github", requireAuth, async (req: AuthRequest, res) => {
  if (!req.userId) return unauthorized(res);

  try {
    await prisma.user.update({
      where: { id: req.userId },
      data: {
        githubId: null,
        githubAccessToken: null,
        githubRefreshToken: null,
        githubTokenExpiresAt: null,
      },
    });
    res.json({ success: true });
  } catch {
    res.status(500).json({
      success: false,
      error: { code: "INTERNAL_ERROR", message: "Could not disconnect GitHub" },
    });
  }
});

router.get("/github/callback", async (req, res) => {
  const code = req.query.code as string | undefined;
  const state = req.query.state as string | undefined;

  if (!code || !state) return settingsRedirect(res, "error");

  let userId: string;
  try {
    const decoded = jwt.verify(state, process.env.JWT_SECRET as string) as { userId: string };
    userId = decoded.userId;
  } catch {
    return settingsRedirect(res, "error");
  }

  try {
    const tokenResponse = await axios.post(
      "https://github.com/login/oauth/access_token",
      {
        client_id: process.env.GITHUB_CLIENT_ID,
        client_secret: process.env.GITHUB_CLIENT_SECRET,
        code,
      },
      { headers: { Accept: "application/json" } }
    );

    const tokenData = tokenResponse.data;

    if (!tokenData.access_token) return settingsRedirect(res, "error");

    const githubAccessToken = tokenData.access_token as string;
    const githubRefreshToken = (tokenData.refresh_token ?? null) as string | null;
    const githubTokenExpiresAt = tokenData.expires_in
      ? new Date(Date.now() + Number(tokenData.expires_in) * 1000)
      : null;

    const githubUserResponse = await axios.get("https://api.github.com/user", {
      headers: { Authorization: `Bearer ${githubAccessToken}` },
    });

    await prisma.user.update({
      where: { id: userId },
      data: {
        githubId: String(githubUserResponse.data.id),
        githubAccessToken: encryptSecret(githubAccessToken),
        githubRefreshToken: githubRefreshToken ? encryptSecret(githubRefreshToken) : null,
        githubTokenExpiresAt,
      },
    });

    return settingsRedirect(res, "connected");
  } catch (err) {
    // Log only the error type: error objects can contain tokens in their headers
    const errCode = (err as { code?: string }).code;
    console.error(
      "GitHub connect failed:",
      errCode ?? (err instanceof Error ? err.name : "unknown")
    );
    // P2002 = that GitHub account is already linked to another CodeGuard user
    return settingsRedirect(res, errCode === "P2002" ? "already_linked" : "error");
  }
});

export default router;