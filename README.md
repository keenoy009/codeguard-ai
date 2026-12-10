<div align="center">

# CodeGuard AI

**AI code review for GitHub pull requests.**
Every pull request gets a score, categorised findings and suggested fixes, shown next to the diff.

[![CI](https://github.com/keenoy009/codeguard-ai/actions/workflows/ci.yml/badge.svg)](https://github.com/keenoy009/codeguard-ai/actions/workflows/ci.yml)
[![License: MIT](https://img.shields.io/badge/license-MIT-blue.svg)](LICENSE)
![TypeScript](https://img.shields.io/badge/TypeScript-strict-3178c6?logo=typescript&logoColor=white)
![Next.js](https://img.shields.io/badge/Next.js-16-000000?logo=nextdotjs)
![Node.js](https://img.shields.io/badge/Node.js-22-339933?logo=nodedotjs&logoColor=white)

**[Live demo → codeguard-mdv5.onrender.com](https://codeguard-mdv5.onrender.com)**

[Features](#features) · [How it works](#how-it-works) · [Run locally](#run-it-locally) · [Deploy](#deploy) · [Design decisions](#design-decisions)

</div>

---

Press **Continue with GitHub**, approve access, and you are done: CodeGuard turns on reviews for
every repository you administer, and every pull request that is opened or updated is reviewed
automatically in the background. Results appear in a
dashboard with the actual code diff, findings pinned to their lines, and trends across your
repositories.

> [!NOTE]
> AI findings are suggestions, not guarantees. CodeGuard is a fast first-pass reviewer, **not** a
> complete security scanner. Always verify its findings.

## Features

**Reviews**
- Automatic review on every push to a pull request (`opened`, `synchronize`, `reopened`); drafts are skipped until marked ready for review
- Overall score plus security, bugs, performance and maintainability scores
- Findings by severity (critical, warning, suggestion, optimization) with a recommendation and a suggested fix
- Split / unified diff viewer with findings pinned to lines, file explorer, PR details sidebar
- Optional summary comment on the pull request, updated on every push
- Dismiss findings (saved on the server), retry failed reviews, re-run any review, copy a review as Markdown
- Live updates: new pull requests and finished reviews appear without reloading, with a progress view while a review runs

**Insights**
- Dashboard, analytics and per-repository analytics with trends
- Security view of all security findings across repositories
- "Better than X% of your reviews" ranking per pull request

**GitHub integration**
- **Continue with GitHub**: one click signs you in (or creates your account from your verified GitHub email)
- Automatic setup: webhooks are added to every repository you administer, new repositories are picked up
  on your next visit, and a per-repository switch turns reviews off; a hook shared by several users is only
  removed when the last one turns it off
- Automatic GitHub token refresh

**App**
- Command palette (Ctrl+K) to jump to any page, action or review
- Onboarding checklist, daily usage meter, toasts, skeleton loading, responsive sidebar

**Production-ready**
- Background jobs with BullMQ + Redis: 3 attempts with exponential backoff, no retries for errors retrying cannot fix
- Several AI models in a fallback list: a retired or busy model moves on to the next
- Per-user daily review limit to protect your AI budget
- Password reset by email, account export and deletion
- One-click deploy to Render, or one-server Docker Compose with automatic HTTPS

## How it works

```mermaid
flowchart LR
    GH[GitHub] -- "pull_request webhook" --> API[Express API]
    API -- "verify HMAC signature, save PR + queued review" --> PG[(PostgreSQL)]
    API -- "enqueue job" --> RQ[(Redis / BullMQ)]
    RQ --> W[Worker]
    W -- "fetch PR files and diff" --> GH
    W -- "diff as data, not instructions" --> LLM[LLM via OpenRouter]
    LLM -- "JSON" --> W
    W -- "validate with zod, save review + findings" --> PG
    UI[Next.js dashboard] -- "REST + JWT" --> API
```

1. GitHub sends a `pull_request` webhook. The API verifies its HMAC-SHA256 signature and answers immediately.
2. The API stores the repository, pull request and a `queued` review, and adds a job to a BullMQ queue.
3. The worker fetches the changed files from GitHub and asks an LLM to review them.
4. The reply must match a strict schema (zod) before anything is saved. Invalid replies are retried, never stored.
5. The dashboard shows the score, findings, and the diff with findings pinned to their lines.

## Tech stack

| Area | Tools |
|---|---|
| Frontend | Next.js 16 (App Router), React 19, TypeScript, Tailwind CSS 4 |
| Backend | Node.js 22, Express 5, TypeScript, zod |
| Data | PostgreSQL + Prisma, Redis + BullMQ |
| AI | OpenRouter (any chat model, with a fallback list) |
| Integrations | GitHub OAuth, REST API, webhooks; Resend for email |
| Quality | Vitest, GitHub Actions CI, Dependabot |
| Deploy | Docker, Render Blueprint, Docker Compose + Caddy |

## Project structure

```
apps/
  api/        Express API, webhook receiver, BullMQ worker, Prisma schema and migrations
  web/        Next.js dashboard
scripts/      dev.js (API + web in one terminal), start.js (all-in-one container entry)
Dockerfile    all-in-one image used by Render
render.yaml   Render Blueprint (web service + Postgres + Redis)
docker-compose.prod.yml + Caddyfile   one-server deploy with HTTPS
```

## Run it locally

Requirements: Node.js 22+, Docker (for Postgres and Redis), a
[GitHub OAuth App](https://github.com/settings/developers) with callback
`http://localhost:4000/auth/github/callback`, an [OpenRouter](https://openrouter.ai) API key,
and [ngrok](https://ngrok.com) so GitHub can reach your webhook.

```bash
git clone https://github.com/keenoy009/codeguard-ai.git
cd codeguard-ai
npm install
docker compose up -d                       # Postgres + Redis
cp apps/api/.env.example apps/api/.env     # then fill in the values
cd apps/api && npx prisma migrate dev && cd ../..
npm run dev                                # API on :4000 (worker inside), web on :3000
```

Then open http://localhost:3000 and press **Continue with GitHub**. Reviews are turned on for your
repositories automatically. Run `ngrok http 4000` first: the API finds the tunnel address by itself
and uses it for the webhooks.

<details>
<summary>Environment variables</summary>

Required (`apps/api/.env`): `DATABASE_URL`, `JWT_SECRET`, `REDIS_URL`, `GITHUB_CLIENT_ID`,
`GITHUB_CLIENT_SECRET`, `GITHUB_WEBHOOK_SECRET`, `OPENROUTER_API_KEY`, `OPENROUTER_MODEL`
(comma-separated list, tried in order).

Optional: `PORT` (4000), `FRONTEND_URL`, `GITHUB_CALLBACK_URL`, `PUBLIC_API_URL` (where GitHub
reaches the API), `TOKEN_ENCRYPTION_KEY` (defaults to `JWT_SECRET`), `REVIEW_DAILY_LIMIT` (25),
`RESEND_API_KEY` + `EMAIL_FROM` (password-reset email; without them the link is logged),
`TRUST_PROXY=1` behind a reverse proxy, `RUN_WORKER=false` to run the worker separately
(`npm run worker --workspace=api`). On Render, the public URLs are derived from
`RENDER_EXTERNAL_URL` automatically. The web app reads `API_URL` (default `http://localhost:4000`).

</details>

## Deploy

[![Deploy to Render](https://render.com/images/deploy-to-render-button.svg)](https://render.com/deploy?repo=https://github.com/keenoy009/codeguard-ai)

The button creates the web service, PostgreSQL and Redis from [`render.yaml`](render.yaml) and
generates the secrets. You only paste your GitHub OAuth App and OpenRouter keys. Prefer your own
server? `docker-compose.prod.yml` runs everything on one machine with automatic HTTPS.
Step-by-step guide for both: **[DEPLOY.md](DEPLOY.md)**.

## Tests

```bash
npm run typecheck   # API type-check
npm test            # API tests (Vitest)
npm run build       # API production compile + web build
```

The suite covers webhook signature verification and multi-user delivery, the daily limit, AI
response validation, prompt-injection handling and model fallback, token encryption, password
reset, auth middleware, rate limiting, webhook setup, and review retry/dismiss. CI runs all of it
plus a Docker image build on every push and pull request.

## Design decisions

- **Why a queue?** GitHub expects a webhook reply within seconds and an AI review takes much
  longer. The webhook only validates, saves and enqueues, so it always answers fast, and
  failures are retried instead of lost.
- **Why verify signatures?** The webhook URL is public. Without the HMAC check anyone could
  trigger reviews with forged events.
- **Prompt injection:** pull request content is untrusted. The prompt marks it as data, PR text
  cannot close the wrapper tags, secrets are never sent to the model, and the output is
  validated before use.
- **Why 404, not 403?** Asking for another user's review returns the same answer as a missing
  one, so IDs cannot be probed.
- **Cost control:** a per-user daily limit fails visibly instead of silently, and fatal AI
  configuration errors (bad key, no credits) stop at once instead of retrying.
- **Few dependencies:** the rate limiter, security headers, email client and dev runner are
  small hand-written modules.

See [SECURITY.md](SECURITY.md) for how data is protected and how to report a vulnerability.

## Known limitations

- Emails are not verified at sign-up, and the login JWT lives in `localStorage` (an `httpOnly`
  cookie is planned).
- The rate limiter is in memory, so run a single API instance.
- The OAuth scope is `repo`, which is broader than ideal; a GitHub App would narrow it.
- Only the first 300 files and 30,000 characters of a diff are reviewed. "Apply fix" copies the
  change; CodeGuard never writes to repositories.
- Free AI models are rate limited and review quality depends on the model. The AI can miss real issues.

## Roadmap

- [ ] Inline per-line GitHub review comments
- [ ] "Ask CodeGuard" chat about a pull request
- [ ] Repository-aware context (RAG)
- [ ] GitHub App instead of the OAuth `repo` scope
- [ ] Email verification and `httpOnly` cookie sessions
- [ ] Web tests (components + Playwright smoke test)

## Contributing

Contributions are welcome. Read [CONTRIBUTING.md](CONTRIBUTING.md) to get started.

## License

[MIT](LICENSE)
