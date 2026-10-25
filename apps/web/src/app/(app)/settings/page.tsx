"use client";

import { useEffect, useState } from "react";
import { apiFetch, ApiError } from "@/lib/api";

interface GithubStatus {
  connected: boolean;
  login: string | null;
  needsReconnect: boolean;
}

const BANNERS: Record<string, { tone: string; text: string }> = {
  connected: {
    tone: "border-emerald-400/30 bg-emerald-400/10 text-emerald-200",
    text: "GitHub connected.",
  },
  already_linked: {
    tone: "border-amber-400/30 bg-amber-400/10 text-amber-200",
    text: "That GitHub account is already linked to another CodeGuard account.",
  },
  error: {
    tone: "border-red-500/30 bg-red-500/10 text-red-300",
    text: "Could not connect GitHub. Please try again.",
  },
};

function Section({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <section className="rounded-xl border border-white/10 bg-white/[0.03] p-5">
      <h2 className="mb-4 text-sm font-semibold text-slate-200">{title}</h2>
      {children}
    </section>
  );
}

export default function SettingsPage() {
  const [email, setEmail] = useState<string | null>(null);
  const [github, setGithub] = useState<GithubStatus | null>(null);
  const [banner, setBanner] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    const result = new URLSearchParams(window.location.search).get("github");
    if (result && BANNERS[result]) {
      setBanner(result);
      window.history.replaceState(null, "", "/settings");
    }

    apiFetch<{ email: string }>("/api/me")
      .then((data) => setEmail(data.email))
      .catch(() => {});

    apiFetch<GithubStatus>("/auth/github/status")
      .then(setGithub)
      .catch((err) =>
        setError(err instanceof ApiError ? err.message : "Could not check the GitHub connection")
      );
  }, []);

  async function connect() {
    setBusy(true);
    setError(null);
    try {
      const data = await apiFetch<{ url: string }>("/auth/github/url");
      window.location.href = data.url;
    } catch (err) {
      setError(err instanceof ApiError ? err.message : "Could not start the GitHub connection");
      setBusy(false);
    }
  }

  const label = !github?.connected
    ? "Connect GitHub"
    : github.needsReconnect
      ? "Reconnect GitHub"
      : "Reconnect";

  return (
    <div className="mx-auto max-w-3xl space-y-4">
      <div>
        <h1 className="text-xl font-semibold text-white">Settings</h1>
        <p className="mt-1 text-sm text-slate-400">Your account and GitHub connection.</p>
      </div>

      {banner && (
        <p className={`rounded-lg border px-4 py-3 text-sm ${BANNERS[banner].tone}`}>
          {BANNERS[banner].text}
        </p>
      )}

      {error && (
        <p className="rounded-lg border border-red-500/30 bg-red-500/10 px-4 py-3 text-sm text-red-300">
          {error}
        </p>
      )}

      <Section title="Profile">
        <p className="text-xs text-slate-500">Email</p>
        <p className="mt-1 text-sm text-slate-200">{email ?? "Loading..."}</p>
      </Section>

      <Section title="GitHub connection">
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div>
            {!github && !error && <p className="text-sm text-slate-500">Checking...</p>}

            {github && !github.connected && (
              <p className="text-sm text-slate-300">
                Not connected. Connect GitHub so CodeGuard can read your pull requests.
              </p>
            )}

            {github?.connected && !github.needsReconnect && (
              <p className="flex items-center gap-2 text-sm text-slate-200">
                <span className="h-2 w-2 rounded-full bg-emerald-400" />
                Connected{github.login ? ` as ${github.login}` : ""}
              </p>
            )}

            {github?.connected && github.needsReconnect && (
              <p className="flex items-center gap-2 text-sm text-amber-200">
                <span className="h-2 w-2 rounded-full bg-amber-400" />
                The GitHub connection expired. Reconnect to keep reviews working.
              </p>
            )}

            <p className="mt-2 text-xs text-slate-500">
              CodeGuard asks for the <code className="text-slate-400">repo</code> permission so it
              can read pull request code. It never changes your repositories.
            </p>
          </div>

          <button
            onClick={connect}
            disabled={busy || (!github && !error)}
            className="rounded-lg bg-gradient-to-r from-indigo-500 to-violet-600 px-4 py-2 text-sm font-semibold text-white shadow-lg shadow-indigo-900/40 transition hover:brightness-110 disabled:opacity-60"
          >
            {busy ? "Opening GitHub..." : label}
          </button>
        </div>
      </Section>

      <Section title="Review a repository">
        <p className="text-sm text-slate-300">
          After connecting, add a webhook to each repository you want reviewed, in the repository's
          GitHub settings under Webhooks:
        </p>
        <ul className="mt-3 space-y-1.5 text-sm text-slate-400">
          <li>
            Payload URL:{" "}
            <code className="text-slate-300">https://&lt;your-api-address&gt;/api/webhooks/github</code>
          </li>
          <li>
            Content type: <code className="text-slate-300">application/json</code>
          </li>
          <li>Secret: the webhook secret configured on the server</li>
          <li>Events: only &quot;Pull requests&quot;</li>
        </ul>
        <p className="mt-3 text-xs text-slate-500">
          CodeGuard reviews a pull request when it is opened, reopened, or updated with new commits.
        </p>
      </Section>
    </div>
  );
}