export interface Profile {
  id: string;
  email: string;
  name: string | null;
  createdAt: string;
  githubConnected: boolean;
  commentOnPrs: boolean;
}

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