import { Router, Response } from "express";
import bcrypt from "bcrypt";
import jwt from "jsonwebtoken";
import axios from "axios";
import { z } from "zod";
import { prisma } from "../prisma";
import { requireAuth, AuthRequest } from "../middleware/requireAuth";
import { encryptSecret } from "../lib/crypto";
import { rateLimit } from "../middleware/rateLimit";
import { getValidGithubToken, GithubAuthError } from "../githubToken";

const router = Router();

// Slow down password guessing and mass sign-ups
const authLimiter = rateLimit({ windowMs: 15 * 60 * 1000, max: 20 });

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

function frontendUrl(): string {
  return process.env.FRONTEND_URL ?? "http://localhost:3000";
}

function buildAuthorizeUrl(userId: string | undefined): string {
  const state = jwt.sign({ userId }, process.env.JWT_SECRET as string, {
    expiresIn: "10m",
  });

  const params = new URLSearchParams({
    client_id: process.env.GITHUB_CLIENT_ID as string,
    redirect_uri:
      process.env.GITHUB_CALLBACK_URL ?? "http://localhost:4000/auth/github/callback",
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