"use client";

import { createContext, useCallback, useContext, useEffect, useRef, useState } from "react";
import { apiFetch, ApiError } from "./api";
import { GithubStatus, Profile, PROFILE_EVENT, SyncResult } from "./user";
import { toast } from "./toast";

// Shared state of the signed-in app: the profile, the GitHub connection and the repository
// sync. The app shell loads it once; any page can read it with useSession().

interface SessionValue {
  profile: Profile | null;
  github: GithubStatus | null;
  syncing: boolean;
  reloadProfile: () => void;
  reloadGithub: () => Promise<GithubStatus | null>;
  syncRepos: (opts?: { force?: boolean; quiet?: boolean }) => Promise<SyncResult | null>;
  connectGithub: () => Promise<void>;
}

const SessionContext = createContext<SessionValue | null>(null);

export function useSession(): SessionValue {
  const value = useContext(SessionContext);
  if (!value) throw new Error("useSession must be used inside <SessionProvider>");
  return value;
}

export function SessionProvider({ children }: { children: React.ReactNode }) {
  const [profile, setProfile] = useState<Profile | null>(null);
  const [github, setGithub] = useState<GithubStatus | null>(null);
  const [syncing, setSyncing] = useState(false);
  const started = useRef(false);

  const reloadProfile = useCallback(() => {
    apiFetch<Profile>("/api/me")
      .then(setProfile)
      .catch(() => {});
  }, []);

  const reloadGithub = useCallback(async () => {
    try {
      const status = await apiFetch<GithubStatus>("/auth/github/status");
      setGithub(status);
      return status;
    } catch {
      return null;
    }
  }, []);

  const syncRepos = useCallback(
    async (opts: { force?: boolean; quiet?: boolean } = {}) => {
      setSyncing(true);
      try {
        const result = await apiFetch<SyncResult & { success: true }>("/api/repositories/sync", {
          method: "POST",
          body: JSON.stringify({ force: opts.force === true }),
        });
        if (result.enabled > 0) {
          toast.success(
            `Reviews turned on for ${result.enabled} ${result.enabled === 1 ? "repository" : "repositories"}`,
            "New pull requests there are reviewed automatically."
          );
        } else if (!opts.quiet && !result.skipped) {
          toast.info("Repositories are up to date", `${result.active} with reviews on.`);
        }
        if (!opts.quiet && result.failed > 0) {
          toast.error(`${result.failed} repositories could not be set up`, "Try again in a moment.");
        }
        await reloadGithub();
        return result;
      } catch (err) {
        if (!opts.quiet) {
          toast.error("Could not sync repositories", err instanceof ApiError ? err.message : undefined);
        }
        return null;
      } finally {
        setSyncing(false);
      }
    },
    [reloadGithub]
  );

  const connectGithub = useCallback(async () => {
    try {
      const data = await apiFetch<{ url: string }>("/auth/github/url");
      window.location.href = data.url;
    } catch (err) {
      toast.error("Could not open GitHub", err instanceof ApiError ? err.message : undefined);
    }
  }, []);

  useEffect(() => {
    if (started.current) return;
    started.current = true;
    reloadProfile();
    // Pick up repositories created since the last visit (the server throttles this)
    reloadGithub().then((status) => {
      if (status?.connected && !status.needsReconnect) syncRepos({ quiet: true });
    });
    window.addEventListener(PROFILE_EVENT, reloadProfile);
    return () => window.removeEventListener(PROFILE_EVENT, reloadProfile);
  }, [reloadProfile, reloadGithub, syncRepos]);

  // While the server is still turning reviews on (right after connecting), poll its progress
  useEffect(() => {
    if (!github?.syncing) return;
    const id = window.setInterval(() => reloadGithub(), 2500);
    return () => window.clearInterval(id);
  }, [github?.syncing, reloadGithub]);

  return (
    <SessionContext.Provider
      value={{ profile, github, syncing: syncing || !!github?.syncing, reloadProfile, reloadGithub, syncRepos, connectGithub }}
    >
      {children}
    </SessionContext.Provider>
  );
}

// Re-runs `load` every `ms` while the tab is visible, and right away when it becomes visible
// again. Used so new pull requests and finished reviews show up without reloading the page.
export function usePolling(load: () => void, ms: number, enabled = true) {
  const saved = useRef(load);
  useEffect(() => {
    saved.current = load;
  });

  useEffect(() => {
    if (!enabled) return;
    const tick = () => {
      if (document.visibilityState === "visible") saved.current();
    };
    const id = window.setInterval(tick, ms);
    document.addEventListener("visibilitychange", tick);
    return () => {
      window.clearInterval(id);
      document.removeEventListener("visibilitychange", tick);
    };
  }, [ms, enabled]);
}
