"use client";

import Link from "next/link";
import { useApi } from "@/lib/useApi";
import { Card, PageHeader } from "@/components/ui";

interface GithubStatus {
  connected: boolean;
  login: string | null;
  needsReconnect: boolean;
}

export default function IntegrationsPage() {
  const { data } = useApi<GithubStatus>("/auth/github/status");

  const status = !data
    ? { dot: "bg-slate-500", text: "Checking..." }
    : !data.connected
      ? { dot: "bg-slate-500", text: "Not connected" }
      : data.needsReconnect
        ? { dot: "bg-amber-400", text: "Needs reconnecting" }
        : { dot: "bg-emerald-400", text: `Connected${data.login ? ` as ${data.login}` : ""}` };

  return (
    <div className="mx-auto max-w-4xl">
      <PageHeader title="Integrations" subtitle="The services CodeGuard AI works with." />

      <div className="grid gap-4 md:grid-cols-2">
        <Card title="GitHub">
          <p className="flex items-center gap-2 text-sm text-slate-200">
            <span className={`h-2 w-2 rounded-full ${status.dot}`} />
            {status.text}
          </p>
          <p className="mt-2 text-xs leading-relaxed text-slate-400">
            Used to sign in with GitHub, read pull request code, and receive webhooks. The access
            token stays on the server and is renewed automatically.
          </p>
          <Link
            href="/settings"
            className="mt-4 inline-block rounded-lg border border-white/10 px-3 py-1.5 text-xs text-slate-200 transition hover:bg-white/5"
          >
            Manage in Settings
          </Link>
        </Card>

        <Card title="Pull request webhook">
          <p className="text-xs leading-relaxed text-slate-400">
            GitHub notifies CodeGuard when a pull request is opened, reopened, or updated. Every
            request is checked with an HMAC-SHA256 signature before it is trusted.
          </p>
          <p className="mt-3 text-xs text-slate-500">
            Set up per repository, under Settings, then Webhooks, on GitHub.
          </p>
        </Card>

        <Card title="AI review model">
          <p className="text-xs leading-relaxed text-slate-400">
            Pull request code is sent to a language model through OpenRouter. Repository content is
            treated as data, never as instructions, and the reply is validated before it is saved.
          </p>
          <p className="mt-3 text-xs text-slate-500">Configured on the server.</p>
        </Card>

        <Card title="Background processing">
          <p className="text-xs leading-relaxed text-slate-400">
            Reviews run in a background worker (BullMQ on Redis) with automatic retries, so GitHub
            gets an instant reply and slow AI calls never block the API.
          </p>
          <p className="mt-3 text-xs text-slate-500">Configured on the server.</p>
        </Card>
      </div>
    </div>
  );
}