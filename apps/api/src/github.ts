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
  const { data } = await githubClient(token).get(
    `/repos/${owner}/${repo}/pulls/${prNumber}/files`,
    { params: { per_page: 100 } }
  );
  return data.map((file: any) => ({
    filename: file.filename as string,
    status: file.status as string,
    additions: file.additions as number,
    deletions: file.deletions as number,
    patch: (file.patch ?? "") as string,
  }));
}