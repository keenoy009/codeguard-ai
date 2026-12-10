import axios from "axios";
import { prisma } from "../prisma";
import { configuredPublicApiUrl } from "./urls";

// Where GitHub can reach this API. In production set PUBLIC_API_URL. While developing,
// if an ngrok tunnel is running on this machine we find its address automatically.
export async function getPublicApiUrl(): Promise<string | null> {
  const configured = configuredPublicApiUrl();
  if (configured) return configured;

  if (process.env.NODE_ENV === "production") return null;

  try {
    const { data } = await axios.get("http://127.0.0.1:4040/api/tunnels", { timeout: 800 });
    const https = (data.tunnels ?? []).find((t: any) => String(t.public_url).startsWith("https://"));
    return https ? String(https.public_url) : null;
  } catch {
    return null;
  }
}

export const WEBHOOK_PATH = "/api/webhooks/github";

// Owner and repo names go into GitHub API paths, so only accept what GitHub itself allows
export const REPO_PART = /^[A-Za-z0-9_.-]{1,100}$/;

// Removes the GitHub webhook of a repository for one user. The hook on GitHub is shared by
// everyone who enabled the repo, so it is only deleted when nobody else still uses it.
export async function releaseWebhook(
  repo: { id: string; githubRepoId: string; owner: string; name: string; webhookId: string | null },
  token: string
): Promise<void> {
  if (!repo.webhookId) return;

  const othersUsingIt = await prisma.repository.count({
    where: { githubRepoId: repo.githubRepoId, webhookId: { not: null }, id: { not: repo.id } },
  });

  if (othersUsingIt === 0) {
    try {
      await axios.delete(
        `https://api.github.com/repos/${repo.owner}/${repo.name}/hooks/${repo.webhookId}`,
        { headers: { Authorization: `Bearer ${token}` }, timeout: 10000 }
      );
    } catch (err) {
      // Already gone on GitHub: nothing left to delete
      if (!(axios.isAxiosError(err) && err.response?.status === 404)) throw err;
    }
  }

  await prisma.repository.update({ where: { id: repo.id }, data: { webhookId: null } });
}
