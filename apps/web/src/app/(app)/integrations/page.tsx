"use client";

import Link from "next/link";
import { useApi } from "@/lib/useApi";
import { ErrorBox, PageHeader } from "@/components/ui";

interface GithubStatus {
  connected: boolean;
  login: string | null;
  avatarUrl: string | null;
  needsReconnect: boolean;
}

interface SystemStatus {
  database: boolean;
  redis: boolean;
  workers: number | null;
  ai: { configured: boolean; model: string | null };
  webhookSecretConfigured: boolean;
  githubOauthConfigured: boolean;
}

type Tone = "ok" | "warn" | "off";

const PILL: Record<Tone, string> = {
  ok: "bg-emerald-500/15 text-emerald-300",
  warn: "bg-amber-500/15 text-amber-300",
  off: "bg-slate-500/15 text-slate-400",
};

const DOT: Record<Tone, string> = {
  ok: "bg-emerald-400",
  warn: "bg-amber-400",
  off: "bg-slate-500",
};

function Pill({ tone, text }: { tone: Tone; text: string }) {
  return (
    <span
      className={`inline-flex items-center gap-1.5 rounded-full px-2.5 py-1 text-xs font-medium ${PILL[tone]}`}
    >
      <span className={`h-1.5 w-1.5 rounded-full ${DOT[tone]}`} />
      {text}
    </span>
  );
}

function Icon({ children }: { children: React.ReactNode }) {
  return (
    <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-indigo-500/15 text-indigo-300 ring-1 ring-inset ring-indigo-400/25">
      <svg
        width="20"
        height="20"
        viewBox="0 0 24 24"
        fill="none"
        stroke="currentColor"
        strokeWidth="2"
        strokeLinecap="round"
        strokeLinejoin="round"
      >
        {children}
      </svg>
    </span>
  );
}

function IntegrationCard({
  icon,
  title,
  description,
  pill,
  details,
  footer,
}: {
  icon: React.ReactNode;
  title: string;
  description: string;
  pill: React.ReactNode;
  details?: { label: string; value: string }[];
  footer?: React.ReactNode;
}) {
  return (
    <section className="flex flex-col rounded-2xl border border-white/10 bg-gradient-to-b from-white/[0.06] to-white/[0.015] p-5 shadow-xl shadow-black/20">
      <div className="flex items-start gap-4">
        <Icon>{icon}</Icon>
        <div className="min-w-0 flex-1">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h2 className="text-sm font-semibold text-slate-100">{title}</h2>
            {pill}
          </div>
          <p className="mt-1 text-xs leading-relaxed text-slate-400">{description}</p>
        </div>
      </div>

      {details && details.length > 0 && (
        <dl className="mt-4 space-y-2 border-t border-white/10 pt-4">
          {details.map((d) => (
            <div key={d.label} className="flex justify-between gap-4 text-xs">
              <dt className="text-slate-500">{d.label}</dt>
              <dd className="truncate text-right text-slate-300">{d.value}</dd>
            </div>
          ))}
        </dl>
      )}

      {footer && <div className="mt-4">{footer}</div>}
    </section>
  );
}

const PIPELINE = [
  { step: "GitHub", note: "Pull request opened" },
  { step: "Webhook", note: "Signature verified" },
  { step: "Queue", note: "Job saved in Redis" },
  { step: "Worker", note: "Fetches the diff" },
  { step: "AI model", note: "Reviews the code" },
  { step: "Database", note: "Findings saved" },
];

export default function IntegrationsPage() {
  const system = useApi<SystemStatus>("/api/system/status");
  const github = useApi<GithubStatus>("/auth/github/status");

  if (system.error) return <ErrorBox message={system.error} />;
  if (!system.data || !github.data) {
    return <p className="text-sm text-slate-500">Checking integrations...</p>;
  }

  const s = system.data;
  const g = github.data;

  const githubOk = g.connected && !g.needsReconnect;
  const workerTone: Tone = s.workers === null ? "off" : s.workers > 0 ? "ok" : "warn";

  const problems: string[] = [];
  if (!githubOk) problems.push(g.connected ? "GitHub needs reconnecting" : "GitHub is not connected");
  if (!s.database) problems.push("the database is unreachable");
  if (!s.redis) problems.push("Redis is unreachable");
  if (!s.ai.configured) problems.push("the AI model key is missing");
  if (!s.webhookSecretConfigured) problems.push("the webhook secret is missing");
  if (s.workers === 0) problems.push("no background worker was detected");

  return (
    <div className="mx-auto max-w-5xl">
      <PageHeader title="Integrations" subtitle="The services CodeGuard AI depends on, and their current status." />

      <div
        className={`mb-6 flex items-center gap-3 rounded-2xl border px-5 py-4 ${
          problems.length === 0
            ? "border-emerald-400/30 bg-emerald-400/10"
            : "border-amber-400/30 bg-amber-400/10"
        }`}
      >
        <span
          className={`h-2.5 w-2.5 rounded-full ${problems.length === 0 ? "bg-emerald-400" : "bg-amber-400"}`}
        />
        <p className={`text-sm ${problems.length === 0 ? "text-emerald-100" : "text-amber-100"}`}>
          {problems.length === 0
            ? "All systems operational."
            : `Needs attention: ${problems.join(", ")}.`}
        </p>
      </div>

      <div className="grid gap-4 md:grid-cols-2">
        <IntegrationCard
          icon={
            <path d="M12 .5a11.5 11.5 0 0 0-3.64 22.4c.58.1.79-.25.79-.56v-2c-3.2.7-3.88-1.54-3.88-1.54-.52-1.33-1.28-1.68-1.28-1.68-1.04-.71.08-.7.08-.7 1.15.08 1.76 1.18 1.76 1.18 1.02 1.75 2.68 1.24 3.33.95.1-.74.4-1.24.72-1.53-2.55-.29-5.24-1.28-5.24-5.69 0-1.26.45-2.28 1.18-3.09-.12-.29-.51-1.46.11-3.05 0 0 .97-.31 3.17 1.18a11 11 0 0 1 5.77 0c2.2-1.49 3.17-1.18 3.17-1.18.63 1.59.23 2.76.11 3.05.74.81 1.18 1.83 1.18 3.09 0 4.42-2.7 5.4-5.27 5.68.41.36.78 1.06.78 2.14v3.17c0 .31.21.67.8.56A11.5 11.5 0 0 0 12 .5z" />
          }
          title="GitHub"
          description="Sign-in link, pull request code and webhooks. The access token stays on the server and renews itself."
          pill={
            githubOk ? (
              <Pill tone="ok" text="Connected" />
            ) : g.connected ? (
              <Pill tone="warn" text="Needs reconnecting" />
            ) : (
              <Pill tone="off" text="Not connected" />
            )
          }
          details={[
            { label: "Account", value: g.login ?? "-" },
            { label: "OAuth app configured", value: s.githubOauthConfigured ? "Yes" : "No" },
          ]}
          footer={
            <Link
              href="/settings"
              className="inline-block rounded-lg border border-white/10 px-3 py-1.5 text-xs text-slate-200 transition hover:bg-white/5"
            >
              Manage in Settings
            </Link>
          }
        />

        <IntegrationCard
          icon={
            <>
              <path d="M22 12h-4l-3 9L9 3l-3 9H2" />
            </>
          }
          title="Pull request webhook"
          description="GitHub tells CodeGuard when a pull request opens or changes. Every request is checked with an HMAC-SHA256 signature."
          pill={
            s.webhookSecretConfigured ? (
              <Pill tone="ok" text="Secret configured" />
            ) : (
              <Pill tone="warn" text="Secret missing" />
            )
          }
          details={[
            { label: "Endpoint", value: "/api/webhooks/github" },
            { label: "Events", value: "Pull requests" },
          ]}
        />

        <IntegrationCard
          icon={
            <>
              <path d="M12 2a4 4 0 0 0-4 4v1H6a2 2 0 0 0-2 2v8a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V9a2 2 0 0 0-2-2h-2V6a4 4 0 0 0-4-4z" />
              <circle cx="9" cy="13" r="1" />
              <circle cx="15" cy="13" r="1" />
            </>
          }
          title="AI review model"
          description="Pull request code is sent to a language model as data, never as instructions, and every reply is validated before it is saved."
          pill={
            s.ai.configured ? (
              <Pill tone="ok" text="Configured" />
            ) : (
              <Pill tone="warn" text="Key missing" />
            )
          }
          details={[
            { label: "Provider", value: "OpenRouter" },
            { label: "Model", value: s.ai.model ?? "-" },
          ]}
        />

        <IntegrationCard
          icon={
            <>
              <ellipse cx="12" cy="5" rx="9" ry="3" />
              <path d="M21 12c0 1.66-4 3-9 3s-9-1.34-9-3" />
              <path d="M3 5v14c0 1.66 4 3 9 3s9-1.34 9-3V5" />
            </>
          }
          title="Queue and worker"
          description="Reviews run in the background (BullMQ on Redis) with automatic retries, so GitHub gets an instant reply."
          pill={
            !s.redis ? (
              <Pill tone="warn" text="Redis unreachable" />
            ) : s.workers === null ? (
              <Pill tone="off" text="Worker unknown" />
            ) : s.workers > 0 ? (
              <Pill tone="ok" text="Worker running" />
            ) : (
              <Pill tone="warn" text="No worker detected" />
            )
          }
          details={[
            { label: "Redis", value: s.redis ? "Reachable" : "Unreachable" },
            {
              label: "Workers",
              value: s.workers === null ? "Unknown" : String(s.workers),
            },
          ]}
          footer={
            s.workers === 0 ? (
              <p className="text-xs text-amber-200/80">
                Start the worker, or set RUN_WORKER=true on the API.
              </p>
            ) : undefined
          }
        />

        <IntegrationCard
          icon={
            <>
              <ellipse cx="12" cy="5" rx="9" ry="3" />
              <path d="M3 5v6c0 1.66 4 3 9 3s9-1.34 9-3V5" />
              <path d="M3 11v6c0 1.66 4 3 9 3s9-1.34 9-3v-6" />
            </>
          }
          title="Database"
          description="PostgreSQL stores users, repositories, pull requests, reviews and findings."
          pill={
            s.database ? (
              <Pill tone="ok" text="Reachable" />
            ) : (
              <Pill tone="warn" text="Unreachable" />
            )
          }
          details={[{ label: "Engine", value: "PostgreSQL via Prisma" }]}
        />
      </div>

      <section className="mt-6 rounded-2xl border border-white/10 bg-gradient-to-b from-white/[0.06] to-white/[0.015] p-6 shadow-xl shadow-black/20">
        <h2 className="text-sm font-semibold text-slate-100">How a review happens</h2>
        <p className="mt-1 text-xs text-slate-500">From pull request to saved findings.</p>
        <ol className="mt-5 grid gap-3 sm:grid-cols-3 lg:grid-cols-6">
          {PIPELINE.map((p, i) => (
            <li key={p.step} className="relative rounded-xl border border-white/10 bg-black/20 p-3">
              <span className="text-[11px] font-semibold text-indigo-300">
                {String(i + 1).padStart(2, "0")}
              </span>
              <p className="mt-1 text-sm font-medium text-slate-100">{p.step}</p>
              <p className="mt-0.5 text-xs text-slate-500">{p.note}</p>
            </li>
          ))}
        </ol>
      </section>
    </div>
  );
}