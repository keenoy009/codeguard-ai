export interface Profile {
  id: string;
  email: string;
  name: string | null;
  createdAt: string;
  githubConnected: boolean;
  githubLogin: string | null;
  commentOnPrs: boolean;
  autoReviewAll: boolean;
  hasPassword: boolean;
  usage: { used: number; limit: number };
}

// GET /auth/github/status
export interface GithubStatus {
  connected: boolean;
  login: string | null;
  avatarUrl: string | null;
  needsReconnect: boolean;
  activeRepos?: number;
  pausedRepos?: number;
  autoReviewAll?: boolean;
  syncing?: boolean;
  lastSyncAt?: string | null;
}

// POST /api/repositories/sync
export interface SyncResult {
  skipped?: "not_connected" | "auto_off" | "recent";
  enabled: number;
  active: number;
  needsAdmin: number;
  paused: number;
  failed: number;
}

// Where "Continue with GitHub" starts (proxied to the API)
export const GITHUB_LOGIN_URL = "/backend/auth/github/login";

// Fired after the name is saved, so the sidebar can refresh
export const PROFILE_EVENT = "codeguard:profile";

export function displayName(name: string | null | undefined, email: string | null | undefined): string {
  const trimmed = name?.trim();
  if (trimmed) return trimmed;
  if (!email) return "";
  const local = email.split("@")[0].replace(/[._-]+/g, " ").trim();
  return local.charAt(0).toUpperCase() + local.slice(1);
}

export function firstName(full: string): string {
  return full.split(/\s+/)[0] ?? full;
}

export function initials(full: string): string {
  const letters = full
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((part) => part[0]?.toUpperCase() ?? "");
  return letters.join("") || "?";
}