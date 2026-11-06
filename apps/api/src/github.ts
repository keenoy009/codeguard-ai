import axios from "axios";

function githubClient(token: string) {
  return axios.create({
    baseURL: "https://api.github.com",
    headers: {
      Authorization: `Bearer ${token}`,
      Accept: "application/vnd.github+json",
    },
  });
}

export async function fetchPullRequest(
  token: string,
  owner: string,
  repo: string,
  prNumber: number
) {
  const { data } = await githubClient(token).get(
    `/repos/${owner}/${repo}/pulls/${prNumber}`
  );
  return { title: data.title as string, body: (data.body ?? "") as string };
}

export async function fetchPullRequestFiles(
  token: string,
  owner: string,
  repo: string,
  prNumber: number
) {
  // Up to 3 pages (300 files, the API's own cap is 3000). Later pages are skipped when
  // a page comes back short, so small PRs still cost one request.
  const client = githubClient(token);
  const data: any[] = [];
  for (let page = 1; page <= 3; page++) {
    const res = await client.get(`/repos/${owner}/${repo}/pulls/${prNumber}/files`, {
      params: { per_page: 100, page },
    });
    data.push(...res.data);
    if (res.data.length < 100) break;
  }
  return data.map((file: any) => ({
    filename: file.filename as string,
    status: file.status as string,
    additions: file.additions as number,
    deletions: file.deletions as number,
    patch: (file.patch ?? "") as string,
  }));
}

// Hidden marker so we can find and update our own comment instead of posting a new one per push
export const COMMENT_MARKER = "<!-- codeguard-ai-review -->";

export async function upsertPullRequestComment(
  token: string,
  owner: string,
  repo: string,
  prNumber: number,
  body: string,
  existingCommentId: string | null
): Promise<string> {
  const client = githubClient(token);

  if (existingCommentId) {
    try {
      const { data } = await client.patch(
        `/repos/${owner}/${repo}/issues/comments/${existingCommentId}`,
        { body }
      );
      return String(data.id);
    } catch (err) {
      // Comment was deleted by someone: fall through and post a new one
      if (!(axios.isAxiosError(err) && err.response?.status === 404)) throw err;
    }
  }

  const { data } = await client.post(`/repos/${owner}/${repo}/issues/${prNumber}/comments`, {
    body,
  });
  return String(data.id);
}
