import { Router, Response } from "express";
import bcrypt from "bcrypt";
import jwt from "jsonwebtoken";
import axios from "axios";
import crypto from "crypto";
import { z } from "zod";
import { prisma } from "../prisma";
import { requireAuth, AuthRequest } from "../middleware/requireAuth";
import { encryptSecret } from "../lib/crypto";
import { rateLimit } from "../middleware/rateLimit";
import { sendEmail } from "../lib/email";
import { newResetToken, hashToken } from "../lib/passwordReset";
import { getValidGithubToken, GithubAuthError } from "../githubToken";
import { frontendUrl, githubCallbackUrl } from "../lib/urls";
import { isSyncing, syncInBackground } from "../lib/repoSync";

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

// `repo` lets CodeGuard read pull requests and add webhooks; `user:email` gives the verified
// email needed to create an account with "Continue with GitHub".
const GITHUB_SCOPE = "repo user:email";
const NONCE_COOKIE = "cg_oauth_nonce";

type OAuthState = { mode: "connect"; userId: string } | { mode: "login"; nonce: string };

function buildAuthorizeUrl(state: OAuthState): string {
  const signed = jwt.sign(state, process.env.JWT_SECRET as string, { expiresIn: "10m" });
  const params = new URLSearchParams({
    client_id: process.env.GITHUB_CLIENT_ID as string,
    redirect_uri: githubCallbackUrl(),
    scope: GITHUB_SCOPE,
    state: signed,
  });
  return `https://github.com/login/oauth/authorize?${params.toString()}`;
}

function settingsRedirect(res: Response, result: string) {
  res.redirect(`${frontendUrl()}/settings?github=${result}`);
}

function loginRedirect(res: Response, error: string) {
  res.redirect(`${frontendUrl()}/login?error=${error}`);
}

// Sessions last a week; the web app logs out on the first 401 after that
export function signSession(user: { id: string; email: string }): string {
  return jwt.sign({ userId: user.id, email: user.email }, process.env.JWT_SECRET as string, {
    expiresIn: "7d",
  });
}

function readCookie(header: string | undefined, name: string): string | null {
  for (const part of (header ?? "").split(";")) {
    const [k, ...v] = part.trim().split("=");
    if (k === name) return decodeURIComponent(v.join("="));
  }
  return null;
}

function nonceCookie(value: string, maxAgeSeconds: number): string {
  const secure = frontendUrl().startsWith("https://") ? "; Secure" : "";
  return `${NONCE_COOKIE}=${value}; Path=/; HttpOnly; SameSite=Lax; Max-Age=${maxAgeSeconds}${secure}`;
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

    const token = signSession(user);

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
      prisma.user.update({ where: { id: record.userId }, data: { passwordHash, hasPassword: true } }),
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

// "Continue with GitHub" on the login page: signs in, or creates the account, in one step.
// A random nonce in a short-lived cookie ties the callback to this browser (login CSRF).
router.get("/github/login", authLimiter, (_req, res) => {
  if (!process.env.GITHUB_CLIENT_ID) return loginRedirect(res, "github_unavailable");
  const nonce = crypto.randomBytes(16).toString("hex");
  res.setHeader("Set-Cookie", nonceCookie(nonce, 600));
  res.redirect(buildAuthorizeUrl({ mode: "login", nonce }));
});

// Used from curl: redirects straight to GitHub
router.get("/github", requireAuth, (req: AuthRequest, res) => {
  res.redirect(buildAuthorizeUrl({ mode: "connect", userId: req.userId as string }));
});

// Used by the Settings page: returns the GitHub link so the page can open it
router.get("/github/url", requireAuth, (req: AuthRequest, res) => {
  res.json({ success: true, url: buildAuthorizeUrl({ mode: "connect", userId: req.userId as string }) });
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
        ...(await reviewState(user.id, user.autoReviewAll, user.lastRepoSyncAt)),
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

async function reviewState(userId: string, autoReviewAll: boolean, lastSyncAt: Date | null) {
  const [activeRepos, pausedRepos] = await Promise.all([
    prisma.repository.count({ where: { userId, webhookId: { not: null } } }),
    prisma.repository.count({ where: { userId, reviewsPaused: true } }),
  ]);
  return { activeRepos, pausedRepos, autoReviewAll, syncing: isSyncing(userId), lastSyncAt };
}

interface GithubTokens {
  accessToken: string;
  refreshToken: string | null;
  expiresAt: Date | null;
}

// GitHub answers 200 even when it refuses, with an `error` code instead of a token
type Exchange = { tokens: GithubTokens } | { error: string };

// Problems the operator must fix in the server settings, not the user
const CONFIG_ERRORS = ["incorrect_client_credentials", "redirect_uri_mismatch"];

function failureKind(error: string): "config" | "other" {
  return CONFIG_ERRORS.includes(error) ? "config" : "other";
}

async function exchangeCode(code: string): Promise<Exchange> {
  const { data } = await axios.post(
    "https://github.com/login/oauth/access_token",
    {
      client_id: process.env.GITHUB_CLIENT_ID,
      client_secret: process.env.GITHUB_CLIENT_SECRET,
      code,
    },
    { headers: { Accept: "application/json" }, timeout: 15000 }
  );
  if (!data.access_token) {
    // Only GitHub's error code is logged (e.g. bad_verification_code), never the response
    const error = typeof data.error === "string" ? data.error : "no_access_token";
    console.error("GitHub token exchange refused:", error);
    return { error };
  }
  return {
    tokens: {
      accessToken: data.access_token as string,
      refreshToken: (data.refresh_token ?? null) as string | null,
      expiresAt: data.expires_in ? new Date(Date.now() + Number(data.expires_in) * 1000) : null,
    },
  };
}

function tokenFields(tokens: GithubTokens, githubUser: { id: number; login: string }) {
  return {
    githubId: String(githubUser.id),
    githubLogin: githubUser.login,
    githubAccessToken: encryptSecret(tokens.accessToken),
    githubRefreshToken: tokens.refreshToken ? encryptSecret(tokens.refreshToken) : null,
    githubTokenExpiresAt: tokens.expiresAt,
  };
}

// The primary verified email of the GitHub account (only verified emails can claim an account)
async function verifiedEmail(accessToken: string): Promise<string | null> {
  const { data } = await axios.get("https://api.github.com/user/emails", {
    headers: { Authorization: `Bearer ${accessToken}` },
    timeout: 15000,
  });
  const verified = (data as { email: string; primary: boolean; verified: boolean }[]).filter(
    (e) => e.verified
  );
  const chosen = verified.find((e) => e.primary) ?? verified[0];
  return chosen ? chosen.email.toLowerCase() : null;
}

function logGithubError(label: string, err: unknown) {
  // Log only the error type: error objects can contain tokens in their headers
  const errCode = (err as { code?: string }).code;
  console.error(label, errCode ?? (err instanceof Error ? err.name : "unknown"));
  return errCode;
}

router.get("/github/callback", async (req, res) => {
  const code = req.query.code as string | undefined;
  const stateParam = req.query.state as string | undefined;

  // The user pressed "Cancel" on GitHub (or GitHub refused before asking them)
  const githubError = typeof req.query.error === "string" ? req.query.error : null;

  let state: OAuthState;
  try {
    const decoded = jwt.verify(stateParam ?? "", process.env.JWT_SECRET as string) as any;
    // States made before sign-in existed carry only a userId
    state = decoded.mode === "login" ? decoded : { mode: "connect", userId: decoded.userId };
  } catch {
    console.error("GitHub callback: state missing, invalid or expired");
    return githubError ? loginRedirect(res, "github_denied") : settingsRedirect(res, "expired");
  }

  if (state.mode === "login") {
    const cookieNonce = readCookie(req.headers.cookie, NONCE_COOKIE);
    res.setHeader("Set-Cookie", nonceCookie("", 0));
    if (githubError) {
      console.error("GitHub sign-in: GitHub returned", githubError);
      return loginRedirect(res, githubError === "access_denied" ? "github_denied" : "github");
    }
    if (!cookieNonce || cookieNonce !== state.nonce) {
      console.error(`GitHub sign-in: nonce cookie ${cookieNonce ? "does not match" : "missing"}`);
      return loginRedirect(res, "github_expired");
    }
    if (!code) return loginRedirect(res, "github");
    return finishGithubLogin(code, res);
  }

  if (githubError) {
    console.error("GitHub connect: GitHub returned", githubError);
    return settingsRedirect(res, githubError === "access_denied" ? "denied" : "error");
  }
  if (!code) return settingsRedirect(res, "error");

  try {
    const exchange = await exchangeCode(code);
    if ("error" in exchange) {
      return settingsRedirect(res, failureKind(exchange.error) === "config" ? "config" : "error");
    }
    const { tokens } = exchange;

    const { data: githubUser } = await axios.get("https://api.github.com/user", {
      headers: { Authorization: `Bearer ${tokens.accessToken}` },
      timeout: 15000,
    });

    await prisma.user.update({ where: { id: state.userId }, data: tokenFields(tokens, githubUser) });
    syncInBackground(state.userId);
    return settingsRedirect(res, "connected");
  } catch (err) {
    const errCode = logGithubError("GitHub connect failed:", err);
    // P2002 = that GitHub account is already linked to another CodeGuard user
    return settingsRedirect(res, errCode === "P2002" ? "already_linked" : "error");
  }
});

async function finishGithubLogin(code: string, res: Response) {
  try {
    const exchange = await exchangeCode(code);
    if ("error" in exchange) {
      return loginRedirect(res, failureKind(exchange.error) === "config" ? "github_config" : "github");
    }
    const { tokens } = exchange;

    const { data: githubUser } = await axios.get("https://api.github.com/user", {
      headers: { Authorization: `Bearer ${tokens.accessToken}` },
      timeout: 15000,
    });
    const fields = tokenFields(tokens, githubUser);

    // 1. Someone who already linked this GitHub account
    let user = await prisma.user.findUnique({ where: { githubId: fields.githubId } });
    let created = false;

    if (!user) {
      const email = await verifiedEmail(tokens.accessToken);
      if (!email) return loginRedirect(res, "github_email");

      const existing = await prisma.user.findUnique({ where: { email } });
      if (existing?.githubId) return loginRedirect(res, "github_other_account");

      if (existing) {
        // 2. An email/password account with the same verified email: link it
        user = existing;
      } else {
        // 3. New here: create the account. It has no usable password until the user sets one.
        const unusable = await bcrypt.hash(crypto.randomBytes(32).toString("hex"), 10);
        user = await prisma.user.create({
          data: {
            email,
            name: (githubUser.name || githubUser.login || "").slice(0, 80) || null,
            passwordHash: unusable,
            hasPassword: false,
          },
        });
        created = true;
      }
    }

    user = await prisma.user.update({ where: { id: user.id }, data: fields });
    syncInBackground(user.id);

    // The token travels in the URL fragment, which browsers never send to servers
    const token = signSession(user);
    return res.redirect(`${frontendUrl()}/auth/callback#token=${token}${created ? "&new=1" : ""}`);
  } catch (err) {
    logGithubError("GitHub sign-in failed:", err);
    return loginRedirect(res, "github");
  }
}

export default router;