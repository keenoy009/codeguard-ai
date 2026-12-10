// Public addresses of the app. Each one can be set explicitly; otherwise, on hosts that tell us
// our own public URL (Render sets RENDER_EXTERNAL_URL), we assume the single-domain layout where
// the web app is public and forwards /backend/* and the webhook to this API.

function trimSlash(url: string): string {
  return url.trim().replace(/\/+$/, "");
}

function hostUrl(): string | null {
  const url = process.env.RENDER_EXTERNAL_URL?.trim();
  return url ? trimSlash(url) : null;
}

export function frontendUrl(): string {
  const configured = process.env.FRONTEND_URL?.trim();
  if (configured) return trimSlash(configured);
  return hostUrl() ?? "http://localhost:3000";
}

export function githubCallbackUrl(): string {
  const configured = process.env.GITHUB_CALLBACK_URL?.trim();
  if (configured) return configured;
  const host = hostUrl();
  return host ? `${host}/backend/auth/github/callback` : "http://localhost:4000/auth/github/callback";
}

// Where GitHub can reach the API (null: unknown, the caller decides what to do)
export function configuredPublicApiUrl(): string | null {
  const configured = process.env.PUBLIC_API_URL?.trim();
  if (configured) return trimSlash(configured);
  return hostUrl();
}

// Link base for PR comments; only when a real public address is known
export function publicFrontendUrl(): string | null {
  const configured = process.env.FRONTEND_URL?.trim();
  if (configured) return trimSlash(configured);
  return hostUrl();
}
