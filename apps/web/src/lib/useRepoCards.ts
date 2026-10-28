"use client";

import { useCallback, useEffect, useState } from "react";
import { apiFetch, ApiError } from "./api";
import { RepoGroup, RepoStats, repoStats } from "./repos";

interface GithubRepo {
  id: number;
  name: string;
  fullName: string;
  language: string | null;
  stars: number;
  updatedAt: string;
}

export interface RepoCard {
  fullName: string;
  name: string;
  owner: string;
  language: string | null;
  stars: number | null;
  pushedAt: string | null;
  group: RepoGroup | null;
  stats: RepoStats | null;
}

function time(iso: string | null | undefined): number {
  return iso ? new Date(iso).getTime() : 0;
}

export function useRepoCards() {
  const [cards, setCards] = useState<RepoCard[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [githubNote, setGithubNote] = useState<string | null>(null);

  const reload = useCallback(async () => {
    const [groupsResult, githubResult] = await Promise.allSettled([
      apiFetch<{ repositories: RepoGroup[] }>("/api/repo-groups"),
      apiFetch<{ repositories: GithubRepo[] }>("/api/repositories"),
    ]);

    if (groupsResult.status === "rejected") {
      const err = groupsResult.reason;
      setError(err instanceof ApiError ? err.message : "Could not load repositories");
      return;
    }
    setError(null);

    let github: GithubRepo[] = [];
    if (githubResult.status === "fulfilled") {
      github = githubResult.value.repositories;
      setGithubNote(null);
    } else {
      const err = githubResult.reason;
      setGithubNote(
        err instanceof ApiError && err.code === "GITHUB_RECONNECT_REQUIRED"
          ? "Reconnect GitHub in Settings to also list your other repositories."
          : "Could not load your GitHub repositories."
      );
    }

    const map = new Map<string, RepoCard>();
    for (const g of github) {
      map.set(g.fullName, {
        fullName: g.fullName,
        name: g.name,
        owner: g.fullName.split("/")[0],
        language: g.language,
        stars: g.stars,
        pushedAt: g.updatedAt,
        group: null,
        stats: null,
      });
    }
    for (const group of groupsResult.value.repositories) {
      const existing = map.get(group.fullName);
      map.set(group.fullName, {
        fullName: group.fullName,
        name: group.name,
        owner: group.owner,
        language: existing?.language ?? null,
        stars: existing?.stars ?? null,
        pushedAt: existing?.pushedAt ?? null,
        group,
        stats: repoStats(group),
      });
    }

    const list = Array.from(map.values()).sort((a, b) => {
      const byReview = time(b.stats?.lastReviewAt) - time(a.stats?.lastReviewAt);
      if (byReview !== 0) return byReview;
      return time(b.pushedAt) - time(a.pushedAt) || a.name.localeCompare(b.name);
    });

    setCards(list);
  }, []);

  useEffect(() => {
    reload();
  }, [reload]);

  return { cards, error, githubNote, reload };
}