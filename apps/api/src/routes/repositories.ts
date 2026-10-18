import { Router, Response } from "express";
import axios from "axios";
import { prisma } from "../prisma";
import { requireAuth, AuthRequest } from "../middleware/requireAuth";
import { getValidGithubToken, GithubAuthError } from "../githubToken";

const router = Router();

async function getTokenForRequest(userId: string | undefined): Promise<string> {
  const user = await prisma.user.findUnique({ where: { id: userId } });
  if (!user) {
    throw new GithubAuthError("User not found");
  }
  return getValidGithubToken(user);
}

function handleGithubError(err: unknown, res: Response) {
  if (err instanceof GithubAuthError) {
    return res.status(400).json({
      success: false,
      error: { code: "GITHUB_RECONNECT_REQUIRED", message: err.message },
    });
  }

  if (axios.isAxiosError(err) && err.response) {
    const status = err.response.status;
    if (status === 401) {
      return res.status(400).json({
        success: false,
        error: {
          code: "GITHUB_RECONNECT_REQUIRED",
          message: "GitHub rejected the token, please reconnect GitHub",
        },
      });
    }
    if (status === 404) {
      return res.status(404).json({
        success: false,
        error: { code: "GITHUB_NOT_FOUND", message: "Repository or pull request not found" },
      });
    }
  }

  console.error("GitHub request failed:", err);
  return res.status(502).json({
    success: false,
    error: { code: "GITHUB_REQUEST_FAILED", message: "Could not reach GitHub" },
  });
}

router.get("/", requireAuth, async (req: AuthRequest, res) => {
  try {
    const token = await getTokenForRequest(req.userId);

    const githubResponse = await axios.get("https://api.github.com/user/repos", {
      headers: { Authorization: `Bearer ${token}` },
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
  } catch (err) {
    handleGithubError(err, res);
  }
});

router.get("/:owner/:repo/pulls", requireAuth, async (req: AuthRequest, res) => {
  const { owner, repo } = req.params;

  try {
    const token = await getTokenForRequest(req.userId);

    const githubResponse = await axios.get(
      `https://api.github.com/repos/${owner}/${repo}/pulls`,
      {
        headers: { Authorization: `Bearer ${token}` },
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
  } catch (err) {
    handleGithubError(err, res);
  }
});

router.get(
  "/:owner/:repo/pulls/:number/files",
  requireAuth,
  async (req: AuthRequest, res) => {
    const { owner, repo, number } = req.params;

    try {
      const token = await getTokenForRequest(req.userId);

      const githubResponse = await axios.get(
        `https://api.github.com/repos/${owner}/${repo}/pulls/${number}/files`,
        {
          headers: { Authorization: `Bearer ${token}` },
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
    } catch (err) {
      handleGithubError(err, res);
    }
  }
);

export default router;