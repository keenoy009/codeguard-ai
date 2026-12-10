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

// ---- Turning reviews on for one repository ----

export class NoAdminError extends Error {}
export class SetupError extends Error {
  constructor(public code: "WEBHOOK_SECRET_MISSING" | "PUBLIC_URL_MISSING", message: string) {
    super(message);
  }
}

// The fields of GitHub's repository object that we use
export interface GithubRepo {
  id: number;
  name: string;
  full_name: string;
  owner: { login: string };
  permissions?: { admin?: boolean };
  archived?: boolean;
  disabled?: boolean;
}

// Where webhooks must point, or a SetupError explaining what the server is missing
export async function webhookTarget(): Promise<{ url: string; secret: string }> {
  const secret = process.env.GITHUB_WEBHOOK_SECRET;
  if (!secret) {
    throw new SetupError("WEBHOOK_SECRET_MISSING", "The server has no GITHUB_WEBHOOK_SECRET configured");
  }
  const publicUrl = await getPublicApiUrl();
  if (!publicUrl) {
    throw new SetupError(
      "PUBLIC_URL_MISSING",
      "The server does not know its public address. Set PUBLIC_API_URL (or start ngrok when developing)."
    );
  }
  return { url: publicUrl + WEBHOOK_PATH, secret };
}

// Creates (or reuses) the GitHub webhook for a repository and records it for the user.
// Pass `repoData` when the caller already has GitHub's repository object.
export async function enableRepoReviews(opts: {
  userId: string;
  token: string;
  owner: string;
  repo: string;
  repoData?: GithubRepo;
  target?: { url: string; secret: string };
}): Promise<void> {
  const target = opts.target ?? (await webhookTarget());
  const hookBody = {
    name: "web",
    active: true,
    events: ["pull_request"],
    config: { url: target.url, content_type: "json", secret: target.secret, insecure_ssl: "0" },
  };

  const github = axios.create({
    baseURL: `https://api.github.com/repos/${opts.owner}/${opts.repo}`,
    headers: { Authorization: `Bearer ${opts.token}`, Accept: "application/vnd.github+json" },
    timeout: 15000,
  });

  const repoData: GithubRepo = opts.repoData ?? (await github.get("")).data;
  if (!repoData.permissions?.admin) throw new NoAdminError("You need admin access to this repository");

  const githubRepoId = String(repoData.id);
  const existing = await prisma.repository.findUnique({
    where: { userId_githubRepoId: { userId: opts.userId, githubRepoId } },
  });

  // Reuse a hook we already made, or one added by hand for this endpoint, instead of duplicating it
  let hookId: string | null = null;
  if (existing?.webhookId) {
    try {
      await github.patch(`/hooks/${existing.webhookId}`, hookBody);
      hookId = existing.webhookId;
    } catch (err) {
      if (!(axios.isAxiosError(err) && err.response?.status === 404)) throw err;
    }
  }
  if (!hookId) {
    const { data: hooks } = await github.get("/hooks", { params: { per_page: 100 } });
    const match = hooks.find((h: any) => String(h.config?.url ?? "").endsWith(WEBHOOK_PATH));
    if (match) {
      await github.patch(`/hooks/${match.id}`, hookBody);
      hookId = String(match.id);
    }
  }
  if (!hookId) {
    const { data: created } = await github.post("/hooks", hookBody);
    hookId = String(created.id);
  }

  const fields = {
    owner: repoData.owner.login,
    name: repoData.name,
    fullName: repoData.full_name,
    webhookId: hookId,
    reviewsPaused: false,
  };
  await prisma.repository.upsert({
    where: { userId_githubRepoId: { userId: opts.userId, githubRepoId } },
    update: fields,
    create: { userId: opts.userId, githubRepoId, ...fields },
  });
}
