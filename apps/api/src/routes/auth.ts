import { Router } from "express";
import bcrypt from "bcrypt";
import jwt from "jsonwebtoken";
import axios from "axios";
import { prisma } from "../prisma";
import { requireAuth, AuthRequest } from "../middleware/requireAuth";

const router = Router();

router.post("/register", async (req, res) => {
  const { email, password } = req.body;

  if (!email || !password) {
    return res.status(400).json({
      success: false,
      error: { code: "MISSING_FIELDS", message: "Email and password are required" },
    });
  }

  const existingUser = await prisma.user.findUnique({ where: { email } });
  if (existingUser) {
    return res.status(409).json({
      success: false,
      error: { code: "EMAIL_TAKEN", message: "An account with this email already exists" },
    });
  }

  const passwordHash = await bcrypt.hash(password, 10);

  const user = await prisma.user.create({
    data: { email, passwordHash },
  });

  res.status(201).json({
    success: true,
    user: { id: user.id, email: user.email },
  });
});

router.post("/login", async (req, res) => {
  const { email, password } = req.body;

  if (!email || !password) {
    return res.status(400).json({
      success: false,
      error: { code: "MISSING_FIELDS", message: "Email and password are required" },
    });
  }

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
    user: { id: user.id, email: user.email },
  });
});

router.get("/github", requireAuth, (req: AuthRequest, res) => {
  const state = jwt.sign(
    { userId: req.userId },
    process.env.JWT_SECRET as string,
    { expiresIn: "10m" }
  );

  const redirectUri = "http://localhost:4000/auth/github/callback";
  const githubAuthUrl = `https://github.com/login/oauth/authorize?client_id=${process.env.GITHUB_CLIENT_ID}&redirect_uri=${redirectUri}&scope=repo&state=${state}`;

  res.redirect(githubAuthUrl);
});

router.get("/github/callback", async (req, res) => {
  const code = req.query.code as string;
  const state = req.query.state as string;

  if (!code || !state) {
    return res.status(400).json({
      success: false,
      error: { code: "MISSING_PARAMS", message: "Missing code or state from GitHub" },
    });
  }

  let userId: string;
  try {
    const decoded = jwt.verify(state, process.env.JWT_SECRET as string) as { userId: string };
    userId = decoded.userId;
  } catch (err) {
    return res.status(401).json({
      success: false,
      error: { code: "INVALID_STATE", message: "State parameter is invalid or expired" },
    });
  }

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

  if (!tokenData.access_token) {
    return res.status(400).json({
      success: false,
      error: {
        code: "GITHUB_TOKEN_EXCHANGE_FAILED",
        message: tokenData.error_description ?? "GitHub did not return an access token",
      },
    });
  }

  const githubAccessToken = tokenData.access_token as string;
  const githubRefreshToken = (tokenData.refresh_token ?? null) as string | null;
  const githubTokenExpiresAt = tokenData.expires_in
    ? new Date(Date.now() + Number(tokenData.expires_in) * 1000)
    : null;

  const githubUserResponse = await axios.get("https://api.github.com/user", {
    headers: { Authorization: `Bearer ${githubAccessToken}` },
  });

  const githubUser = githubUserResponse.data;

  const updatedUser = await prisma.user.update({
    where: { id: userId },
    data: {
      githubId: String(githubUser.id),
      githubAccessToken,
      githubRefreshToken,
      githubTokenExpiresAt,
    },
  });

  res.json({
    success: true,
    message: "GitHub account connected successfully",
    user: {
      id: updatedUser.id,
      email: updatedUser.email,
      githubId: updatedUser.githubId,
    },
  });
});

export default router;