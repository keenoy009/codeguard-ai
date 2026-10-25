# CodeGuard AI

AI-powered code review for GitHub pull requests. Connect a GitHub account, add a webhook to a repository, and every pull request that is opened or updated is reviewed automatically. The results (a score, categorised findings, suggested fixes) appear in a dashboard next to the actual code diff.

> AI findings are suggestions, not guarantees. CodeGuard is a fast first-pass reviewer and is **not** a complete security scanner. Always verify its findings.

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
3. A separate worker process picks the job up, fetches the changed files from GitHub, and asks an LLM to review them.
4. The reply must match a strict schema (zod) before anything is saved. Invalid replies are retried, never stored.
5. The dashboard shows the score, findings, and the diff with findings pinned to their lines.

## Features

- Email/password accounts (bcrypt, JWT) and GitHub OAuth linking
- GitHub webhook receiver with signature verification (constant-time comparison over the raw body)
- Background reviews: BullMQ + Redis, 3 attempts with exponential backoff, no retries for errors that retrying cannot fix
- GitHub token auto-refresh (OAuth app tokens expire after 8 hours)
- Structured AI output validated with zod; repository content is wrapped as untrusted data in the prompt
- Review page: score ring, severity and category breakdown, split/unified diff viewer, AI comments panel with suggested fixes, file explorer, reviewers, labels, milestone
- Dashboard, analytics, security view, pull request list, repository list
- Per-user data isolation: every query is scoped to the logged-in user, and other users' reviews return 404

## Tech stack

| Area | Tools |
|---|---|
| Frontend | Next.js, React, TypeScript, Tailwind CSS |
| Backend | Node.js, Express, TypeScript |
| Database | PostgreSQL with Prisma |
| Queue | Redis, BullMQ |
| AI | OpenRouter (model set by environment variable) |
| Integrations | GitHub OAuth, REST API, webhooks |
| Testing / CI | Vitest, GitHub Actions |

## Run it locally

Requirements: Node.js 22+, PostgreSQL, Redis (for example `docker run -d -p 6379:6379 redis:7`), a GitHub OAuth App, an OpenRouter API key, and a tunnel such as ngrok so GitHub can reach your webhook.

```bash
npm install
cd apps/api
npx prisma migrate dev
```

Create `apps/api/.env` (names only, use your own values):

```
DATABASE_URL=
JWT_SECRET=
REDIS_URL=redis://localhost:6379
GITHUB_CLIENT_ID=
GITHUB_CLIENT_SECRET=
GITHUB_WEBHOOK_SECRET=
OPENROUTER_API_KEY=
OPENROUTER_MODEL=
```

Optional: `FRONTEND_URL` and `GITHUB_CALLBACK_URL` (default to localhost). The web app uses `API_URL` (defaults to `http://localhost:4000`).

Run each in its own terminal:

```bash
# API
cd apps/api && npm run dev

# Worker
cd apps/api && npx tsx watch src/worker.ts

# Web
cd apps/web && npm run dev
```

Then register, open Settings, connect GitHub, and add a webhook (`/api/webhooks/github`, content type `application/json`, "Pull requests" events only) to a repository.

## Tests

```bash
cd apps/api && npx vitest run
```

Covers webhook signature verification, AI response validation and the authentication middleware.

## Design decisions

- **Why a queue?** GitHub expects a webhook reply within seconds and an AI review takes much longer. The webhook only validates, saves and enqueues, so it always answers fast, and failures are retried instead of lost.
- **Why verify signatures?** The webhook URL is public. Without the HMAC check anyone could trigger reviews with forged events.
- **Prompt injection:** pull request content is untrusted. The prompt marks it as data, secrets are never sent to the model, and the output is validated before use.
- **Why 404, not 403?** Asking for another user's review returns the same answer as a missing one, so IDs cannot be probed.

## Known limitations

- The API and worker are not containerised yet, and there is no hosted deployment.
- GitHub tokens and the login JWT are stored simply: the access token is plain text in the database, and the web app keeps the JWT in `localStorage`. Encrypting tokens and using an `httpOnly` cookie are planned.
- Dismissing a finding is only remembered in the browser. "Apply fix" copies the change; CodeGuard never edits repositories.
- Free AI models are rate limited, and review quality depends on the model. The AI can miss real issues.
- The OAuth scope is `repo`, which is broader than ideal.
- Analytics are computed in application code over the latest 500 reviews; a larger deployment would aggregate in SQL.

## Roadmap

Ask-CodeGuard assistant for a pull request, posting review comments back to GitHub, repository-aware context (RAG), Docker Compose, and a hosted deployment.