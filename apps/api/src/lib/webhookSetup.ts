import axios from "axios";

// Where GitHub can reach this API. In production set PUBLIC_API_URL. While developing,
// if an ngrok tunnel is running on this machine we find its address automatically.
export async function getPublicApiUrl(): Promise<string | null> {
  const configured = process.env.PUBLIC_API_URL?.trim();
  if (configured) return configured.replace(/\/+$/, "");

  if (process.env.NODE_ENV === "production") return null;

  try {
    const { data } = await axios.get("http://127.0.0.1:4040/api/tunnels", { timeout: 800 });
    const https = (data.tunnels ?? []).find((t: any) => String(t.public_url).startsWith("https://"));
    return https ? String(https.public_url) : null;
  } catch {
    return null;
  }
}

export const WEBHOOK_PATH = "/api/webhooks/github";

// Owner and repo names go into GitHub API paths, so only accept what GitHub itself allows
export const REPO_PART = /^[A-Za-z0-9_.-]{1,100}$/;
