import "dotenv/config";
import axios from "axios";
import { User } from "@prisma/client";
import { prisma } from "./prisma";
import { decryptSecret, encryptSecret } from "./lib/crypto";

const REFRESH_MARGIN_MS = 5 * 60 * 1000;

export class GithubAuthError extends Error {}

function isFresh(user: User): boolean {
  if (!user.githubAccessToken) return false;
  if (!user.githubTokenExpiresAt) return true;
  return user.githubTokenExpiresAt.getTime() - Date.now() > REFRESH_MARGIN_MS;
}

export async function getValidGithubToken(user: User): Promise<string> {
  if (!user.githubAccessToken) {
    throw new GithubAuthError("GitHub account is not connected");
  }

  if (isFresh(user)) return decryptSecret(user.githubAccessToken);

  if (!user.githubRefreshToken) {
    throw new GithubAuthError("GitHub token expired, please reconnect GitHub");
  }

  const { data } = await axios.post(
    "https://github.com/login/oauth/access_token",
    {
      client_id: process.env.GITHUB_CLIENT_ID,
      client_secret: process.env.GITHUB_CLIENT_SECRET,
      grant_type: "refresh_token",
      refresh_token: decryptSecret(user.githubRefreshToken),
    },
    { headers: { Accept: "application/json" } }
  );

  if (!data.access_token) {
    // Another job may have just refreshed it (refresh tokens work only once)
    const latest = await prisma.user.findUnique({ where: { id: user.id } });
    if (latest && isFresh(latest) && latest.githubAccessToken) {
      return decryptSecret(latest.githubAccessToken);
    }
    throw new GithubAuthError("Could not refresh GitHub token, please reconnect GitHub");
  }

  await prisma.user.update({
    where: { id: user.id },
    data: {
      githubAccessToken: encryptSecret(data.access_token),
      githubRefreshToken: data.refresh_token ? encryptSecret(data.refresh_token) : null,
      githubTokenExpiresAt: data.expires_in
        ? new Date(Date.now() + Number(data.expires_in) * 1000)
        : null,
    },
  });

  return data.access_token as string;
}