import { Router } from "express";
import axios from "axios";
import { prisma } from "../prisma";
import { requireAuth, AuthRequest } from "../middleware/requireAuth";

const router = Router();

router.get("/", requireAuth, async (req: AuthRequest, res) => {
  const user = await prisma.user.findUnique({ where: { id: req.userId } });

  if (!user || !user.githubAccessToken) {
    return res.status(400).json({
      success: false,
      error: { code: "GITHUB_NOT_CONNECTED", message: "GitHub account is not connected" },
    });
  }

  const githubResponse = await axios.get("https://api.github.com/user/repos", {
    headers: { Authorization: `Bearer ${user.githubAccessToken}` },
    params: { sort: "updated", per_page: 20 },
  });

  const repositories = githubResponse.data.map((repo: any) => ({
    id: repo.id,
    name: repo.name,
    fullName: repo.full_name,
    language: repo.language,
    stars: repo.stargazers_count,
    openIssues: repo.open_issues_count,
    updatedAt: repo.updated_at,
  }));

  res.json({ success: true, repositories });
});

router.get("/:owner/:repo/pulls", requireAuth, async (req: AuthRequest, res) => {
  const { owner, repo } = req.params;

  const user = await prisma.user.findUnique({ where: { id: req.userId } });

  if (!user || !user.githubAccessToken) {
    return res.status(400).json({
      success: false,
      error: { code: "GITHUB_NOT_CONNECTED", message: "GitHub account is not connected" },
    });
  }

  const githubResponse = await axios.get(
    `https://api.github.com/repos/${owner}/${repo}/pulls`,
    {
      headers: { Authorization: `Bearer ${user.githubAccessToken}` },
      params: { state: "all", per_page: 20 },
    }
  );

  const pullRequests = githubResponse.data.map((pr: any) => ({
    number: pr.number,
    title: pr.title,
    state: pr.state,
    author: pr.user.login,
    createdAt: pr.created_at,
    updatedAt: pr.updated_at,
    baseBranch: pr.base.ref,
    headBranch: pr.head.ref,
  }));

  res.json({ success: true, pullRequests });
});

router.get("/:owner/:repo/pulls/:number/files", requireAuth, async (req: AuthRequest, res) => {
  const { owner, repo, number } = req.params;

  const user = await prisma.user.findUnique({ where: { id: req.userId } });

  if (!user || !user.githubAccessToken) {
    return res.status(400).json({
      success: false,
      error: { code: "GITHUB_NOT_CONNECTED", message: "GitHub account is not connected" },
    });
  }

  const githubResponse = await axios.get(
    `https://api.github.com/repos/${owner}/${repo}/pulls/${number}/files`,
    {
      headers: { Authorization: `Bearer ${user.githubAccessToken}` },
      params: { per_page: 50 },
    }
  );

  const files = githubResponse.data.map((file: any) => ({
    filename: file.filename,
    status: file.status,
    additions: file.additions,
    deletions: file.deletions,
    changes: file.changes,
    patch: file.patch,
  }));

  res.json({ success: true, files });
});


export default router;