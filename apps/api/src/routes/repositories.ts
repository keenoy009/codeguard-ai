import { Router, Response } from "express";
import axios from "axios";
import { prisma } from "../prisma";
import { requireAuth, AuthRequest } from "../middleware/requireAuth";
import { getValidGithubToken, GithubAuthError } from "../githubToken";
import { getPublicApiUrl, WEBHOOK_PATH, REPO_PART } from "../lib/webhookSetup";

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

  const secret = process.env.GITHUB_WEBHOOK_SECRET;
  if (!secret) {
    return apiError(res, 500, "WEBHOOK_SECRET_MISSING", "The server has no GITHUB_WEBHOOK_SECRET configured");
  }

  const publicUrl = await getPublicApiUrl();
  if (!publicUrl) {
    return apiError(
      res,
      400,
      "PUBLIC_URL_MISSING",
      "The server does not know its public address. Set PUBLIC_API_URL (or start ngrok when developing)."
    );
  }

  const hookUrl = publicUrl + WEBHOOK_PATH;
  const config = { url: hookUrl, content_type: "json", secret, insecure_ssl: "0" };
  const hookBody = { name: "web", active: true, events: ["pull_request"], config };

  try {
    const token = await getTokenForRequest(req.userId);
    const github = axios.create({
      baseURL: `https://api.github.com/repos/${owner}/${repo}`,
      headers: { Authorization: `Bearer ${token}`, Accept: "application/vnd.github+json" },
    });

    const { data: repoData } = await github.get("");
    if (!repoData.permissions?.admin) {
      return apiError(
        res,
        403,
        "GITHUB_NO_ADMIN",
        "You need admin access to this repository to turn on reviews"
      );
    }

    const githubRepoId = String(repoData.id);
    const existing = await prisma.repository.findUnique({
      where: { userId_githubRepoId: { userId: req.userId, githubRepoId } },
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

    await prisma.repository.upsert({
      where: { userId_githubRepoId: { userId: req.userId, githubRepoId } },
      update: {
        owner: repoData.owner.login,
        name: repoData.name,
        fullName: repoData.full_name,
        webhookId: hookId,
      },
      create: {
        userId: req.userId,
        githubRepoId,
        owner: repoData.owner.login,
        name: repoData.name,
        fullName: repoData.full_name,
        webhookId: hookId,
      },
    });

    res.json({ success: true, enabled: true });
  } catch (err) {
    hookAccessError(err, res);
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
      try {
        await axios.delete(
          `https://api.github.com/repos/${owner}/${repo}/hooks/${stored.webhookId}`,
          { headers: { Authorization: `Bearer ${token}` } }
        );
      } catch (err) {
        // Already gone on GitHub: nothing left to delete
        if (!(axios.isAxiosError(err) && err.response?.status === 404)) throw err;
      }
      await prisma.repository.update({ where: { id: stored.id }, data: { webhookId: null } });
    }

    res.json({ success: true, enabled: false });
  } catch (err) {
    hookAccessError(err, res);
  }
});

export default router;