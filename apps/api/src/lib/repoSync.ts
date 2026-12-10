import axios from "axios";
import { prisma } from "../prisma";
import { getValidGithubToken } from "../githubToken";
import { enableRepoReviews, webhookTarget, GithubRepo } from "./webhookSetup";

// Automatic reviews: once GitHub is connected, every repository the user administers gets
// CodeGuard's webhook, so pull requests are reviewed with no further setup. Runs right after
// connecting, and again (at most every few minutes) when the user opens the app, so new
// repositories are picked up too. Repositories the user turned off stay off.

const RESYNC_AFTER_MS = 10 * 60 * 1000;
const MAX_REPOS = 200;
const CONCURRENCY = 3;

export interface SyncResult {
  skipped?: "not_connected" | "auto_off" | "recent";
  enabled: number; // turned on during this sync
  active: number; // repositories with reviews on after this sync
  needsAdmin: number; // repositories the user can see but cannot add a webhook to
  paused: number; // repositories the user turned off
  failed: number;
}

// One sync per user at a time; callers arriving meanwhile share the running one
const running = new Map<string, Promise<SyncResult>>();

export function isSyncing(userId: string): boolean {
  return running.has(userId);
}

export function syncRepositories(userId: string, opts: { force?: boolean } = {}): Promise<SyncResult> {
  const current = running.get(userId);
  if (current) return current;
  const job = runSync(userId, opts.force === true).finally(() => running.delete(userId));
  running.set(userId, job);
  return job;
}

// For callers that must not wait or fail (e.g. the OAuth callback)
export function syncInBackground(userId: string): void {
  syncRepositories(userId, { force: true }).catch((err) => {
    console.error("Repository sync failed:", err?.code ?? err?.name ?? "unknown");
  });
}

async function listAdminRepos(token: string): Promise<{ admin: GithubRepo[]; other: number }> {
  const admin: GithubRepo[] = [];
  let other = 0;
  for (let page = 1; page <= Math.ceil(MAX_REPOS / 100); page++) {
    const { data } = await axios.get<GithubRepo[]>("https://api.github.com/user/repos", {
      headers: { Authorization: `Bearer ${token}`, Accept: "application/vnd.github+json" },
      params: { per_page: 100, page, sort: "pushed", affiliation: "owner,collaborator,organization_member" },
      timeout: 15000,
    });
    for (const repo of data) {
      if (repo.archived || repo.disabled) continue;
      if (repo.permissions?.admin) admin.push(repo);
      else other += 1;
    }
    if (data.length < 100) break;
  }
  return { admin, other };
}

async function runSync(userId: string, force: boolean): Promise<SyncResult> {
  const empty: SyncResult = { enabled: 0, active: 0, needsAdmin: 0, paused: 0, failed: 0 };
  const user = await prisma.user.findUnique({ where: { id: userId } });
  if (!user?.githubId) return { ...empty, skipped: "not_connected" };

  const activeNow = () =>
    prisma.repository.count({ where: { userId, webhookId: { not: null } } });

  if (!user.autoReviewAll) return { ...empty, skipped: "auto_off", active: await activeNow() };
  if (!force && user.lastRepoSyncAt && Date.now() - user.lastRepoSyncAt.getTime() < RESYNC_AFTER_MS) {
    return { ...empty, skipped: "recent", active: await activeNow() };
  }

  const target = await webhookTarget();
  const token = await getValidGithubToken(user);
  const { admin, other } = await listAdminRepos(token);

  const known = await prisma.repository.findMany({
    where: { userId },
    select: { githubRepoId: true, webhookId: true, reviewsPaused: true },
  });
  const byId = new Map(known.map((r) => [r.githubRepoId, r]));

  const todo = admin.filter((r) => {
    const k = byId.get(String(r.id));
    return !k || (!k.webhookId && !k.reviewsPaused);
  });
  const paused = admin.filter((r) => byId.get(String(r.id))?.reviewsPaused).length;

  let enabled = 0;
  let failed = 0;
  // A few at a time: quick, without hammering GitHub's API
  for (let i = 0; i < todo.length; i += CONCURRENCY) {
    const batch = todo.slice(i, i + CONCURRENCY);
    const results = await Promise.allSettled(
      batch.map((r) =>
        enableRepoReviews({ userId, token, owner: r.owner.login, repo: r.name, repoData: r, target })
      )
    );
    for (const r of results) {
      if (r.status === "fulfilled") enabled += 1;
      else failed += 1;
    }
  }

  await prisma.user.update({ where: { id: userId }, data: { lastRepoSyncAt: new Date() } });
  if (enabled || failed) {
    console.log(`Repository sync for ${userId}: ${enabled} enabled, ${failed} failed`);
  }

  return { enabled, active: await activeNow(), needsAdmin: other, paused, failed };
}
