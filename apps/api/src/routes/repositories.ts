import { Router, Response } from "express";
import axios from "axios";
import { prisma } from "../prisma";
import { requireAuth, AuthRequest } from "../middleware/requireAuth";
import { getValidGithubToken, GithubAuthError } from "../githubToken";
import { releaseWebhook, REPO_PART, enableRepoReviews, NoAdminError, SetupError } from "../lib/webhookSetup";
import { syncRepositories } from "../lib/repoSync";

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

function apiError(res: Response, status: number, code: string, message: string) {
  return res.status(status).json({ success: false, error: { code, message } });
}

// GitHub answers 404 (not 403) when you lack admin rights on a repo's hooks
function hookAccessError(err: unknown, res: Response) {
  if (axios.isAxiosError(err) && [403, 404].includes(err.response?.status ?? 0)) {
    return apiError(
      res,
      403,
      "GITHUB_NO_ADMIN",
      "You need admin access to this repository to manage its webhook"
    );
  }
  return handleGithubError(err, res);
}

// Turn reviews on: CodeGuard creates the GitHub webhook itself, with the server's secret,
// so users never see the secret or visit GitHub's webhook settings.
router.post("/:owner/:repo/webhook", requireAuth, async (req: AuthRequest, res) => {
  const { owner, repo } = req.params as { owner: string; repo: string };
  if (!req.userId) return apiError(res, 401, "UNAUTHORIZED", "Not logged in");
  if (!REPO_PART.test(owner) || !REPO_PART.test(repo)) {
    return apiError(res, 400, "INVALID_INPUT", "Invalid repository name");
  }

  try {
    const token = await getTokenForRequest(req.userId);
    await enableRepoReviews({ userId: req.userId, token, owner, repo });
    res.json({ success: true, enabled: true });
  } catch (err) {
    if (err instanceof SetupError) {
      return apiError(res, err.code === "PUBLIC_URL_MISSING" ? 400 : 500, err.code, err.message);
    }
    if (err instanceof NoAdminError) {
      return apiError(res, 403, "GITHUB_NO_ADMIN", "You need admin access to this repository to turn on reviews");
    }
    hookAccessError(err, res);
  }
});

// Re-check the user's GitHub repositories and turn reviews on for any new ones
router.post("/sync", requireAuth, async (req: AuthRequest, res) => {
  if (!req.userId) return apiError(res, 401, "UNAUTHORIZED", "Not logged in");
  try {
    const result = await syncRepositories(req.userId, { force: req.body?.force === true });
    res.json({ success: true, ...result });
  } catch (err) {
    if (err instanceof SetupError) return apiError(res, 400, err.code, err.message);
    handleGithubError(err, res);
  }
});

// Turn reviews off: removes the webhook from GitHub. Past reviews are kept.
router.delete("/:owner/:repo/webhook", requireAuth, async (req: AuthRequest, res) => {
  const { owner, repo } = req.params as { owner: string; repo: string };
  if (!req.userId) return apiError(res, 401, "UNAUTHORIZED", "Not logged in");
  if (!REPO_PART.test(owner) || !REPO_PART.test(repo)) {
    return apiError(res, 400, "INVALID_INPUT", "Invalid repository name");
  }

  try {
    const stored = await prisma.repository.findFirst({
      where: { userId: req.userId, owner, name: repo },
    });

    if (stored?.webhookId) {
      const token = await getTokenForRequest(req.userId);
      await releaseWebhook(stored, token);
    }
    // Remember the choice, so automatic sync does not turn reviews back on
    if (stored) {
      await prisma.repository.update({ where: { id: stored.id }, data: { reviewsPaused: true } });
    }

    res.json({ success: true, enabled: false });
  } catch (err) {
    hookAccessError(err, res);
  }
});

export default router;