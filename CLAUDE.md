# CodeGuard AI — project guide for Claude

AI code review for GitHub pull requests. A GitHub webhook triggers a background job; an LLM (via OpenRouter) reviews the PR diff; results (score, findings, suggested fixes) are shown in a Next.js dashboard next to the diff. See [README.md](README.md) for the user-facing description.

## Layout

npm-workspaces monorepo (`apps/*`, plus empty `worker/`, `packages/types/`, `docker/` placeholders — nothing in them yet).

```
apps/api   Express 5 + TypeScript (CommonJS), Prisma/Postgres, BullMQ/Redis, zod, vitest
apps/web   Next.js 16 (App Router) + React 19 + Tailwind 4, TypeScript, dark UI only
```

**Web: read `apps/web/AGENTS.md`.** This Next.js version has breaking changes; docs live in `node_modules/next/dist/docs/` (`01-app`, `02-pages`, ...). Check them before writing Next-specific code.

## Commands

```bash
npm install                                   # repo root
cd apps/api && npx prisma migrate dev         # apply migrations (needs DATABASE_URL)
cd apps/api && npx prisma generate            # after schema changes
npm run dev                                   # repo root: API (+ in-process worker) and web together
npm run dev:api / npm run dev:web             # or separately: API port 4000, web port 3000
npm run worker --workspace=api                # standalone worker (only with RUN_WORKER=false)
cd apps/api && npx vitest run                 # tests
cd apps/api && npx tsc --noEmit               # typecheck API
cd apps/web && npm run build                  # CI builds web; `npm run lint` = eslint
```

CI ([.github/workflows/ci.yml](.github/workflows/ci.yml)): npm ci → prisma generate → API `tsc --noEmit` → API vitest → web build. Keep all four green. Web has no tests.

Env vars (`apps/api/.env`, gitignored): `DATABASE_URL`, `JWT_SECRET`, `REDIS_URL`, `GITHUB_CLIENT_ID`, `GITHUB_CLIENT_SECRET`, `GITHUB_WEBHOOK_SECRET`, `OPENROUTER_API_KEY`, `OPENROUTER_MODEL`; optional `PORT` (4000), `FRONTEND_URL` (http://localhost:3000), `GITHUB_CALLBACK_URL` (http://localhost:4000/auth/github/callback), `TOKEN_ENCRYPTION_KEY` (defaults to `JWT_SECRET`), `TRUST_PROXY`, `PUBLIC_API_URL` (API's public address for webhook creation; in dev auto-detected from a local ngrok at 127.0.0.1:4040), `RUN_WORKER` (the API runs the worker in-process unless this is `false`). Web: `API_URL` (default http://localhost:4000). `config.ts` `checkEnv` exits at startup if `DATABASE_URL`/`JWT_SECRET`/`REDIS_URL` are missing. `docker-compose.yml` runs local Postgres+Redis. Never read/print/commit `.env`.

## Backend architecture (`apps/api/src`)

Review pipeline:
1. `routes/webhooks.ts` `POST /api/webhooks/github` — verifies HMAC (`lib/signature.ts`, constant-time over `req.rawBody`, captured in `index.ts` via `express.json({verify})`, 5mb limit). Handles only `pull_request` with action `opened|synchronize|reopened`. Finds user by `repository.owner.id` == `User.githubId` (so only repos owned by a linked user work, not org repos), upserts Repository + PullRequest, creates a `queued` Review (a **new Review row per push**), enqueues job. Each delivery is deduplicated via Redis (`x-github-delivery`, 24h). Queue failure marks the review `failed`.
2. `queue.ts` — BullMQ queue `review-pr`, 3 attempts, exponential backoff 5s. `redis.ts` creates the shared ioredis connection (`maxRetriesPerRequest: null`).
3. `worker.ts` — concurrency 2. Sets `processing`, loads user by `ownerGithubId`, gets a valid token (`githubToken.ts` refreshes if <5 min left; GitHub refresh tokens are single-use, so it re-reads the user on refresh failure), fetches PR + files (`github.ts`, up to 300 files, paged), calls `ai.reviewPullRequest`, then saves review + findings in one `$transaction`. If `User.commentOnPrs`, it upserts one summary comment on the PR (`lib/comment.ts`, marker + `PullRequest.githubCommentId`); comment failures never fail the review. SIGTERM/SIGINT close the worker gracefully. Non-retryable problems throw `UnrecoverableError`. The `failed` handler marks the Review `failed` only on the final attempt.
4. `ai.ts` — OpenRouter chat completion (temp 0.2, 120s timeout). Prompt treats PR content as untrusted data (`<pull_request>` tags). `neutralize()` stops PR text from closing the prompt's wrapper tags. Limits: 6000 chars/patch, 30000 total, 2000 for description. `extractJson` takes first `{` to last `}`; the result **must** pass `reviewSchema` (zod) or the job fails/retries. `reviewSchema` enums must stay in sync with the Prisma enums and web types.

HTTP routes (all JSON; success `{success:true,...}`, errors `{success:false,error:{code,message}}`; protected by `middleware/requireAuth.ts`, a Bearer JWT that sets `req.userId`/`req.email`):
- `auth.ts` (`/auth`): `POST register|login`, GitHub OAuth (`GET /github` redirect, `/github/url`, `/github/status`, `/github/callback`, `DELETE /github`). OAuth `state` is a 10-min JWT carrying userId. Scope `repo`. Login JWT lasts 1h. `register`/`login` are rate limited (`middleware/rateLimit.ts`, in-memory, 20 per 15 min per IP). GitHub tokens are encrypted with `lib/crypto.ts` (`enc:v1:` AES-GCM; legacy plaintext still readable) — always go through `encryptSecret`/`decryptSecret`, never read `githubAccessToken` directly.
- `account.ts` (`/api`): `GET/PATCH /me` (name, `commentOnPrs`), `POST /me/password`, `GET /me/export`, `DELETE /me` (cascade deletes everything).
- `repositories.ts` (`/api/repositories`): live GitHub proxy — repo list (20), PRs (20), PR files (50).
- Also in `repositories.ts`: `POST/DELETE /:owner/:repo/webhook` — "Enable/Turn off reviews": creates/updates/removes the GitHub webhook (server secret, `pull_request` events; needs repo admin; reuses an existing hook whose URL ends in `/api/webhooks/github`) and stores `Repository.webhookId`. Helpers in `lib/webhookSetup.ts`. The webhook handler resolves the user via the enabled `Repository` row first (works for org repos), else by repo owner's `githubId`; jobs carry `userId`.
- `reviews.ts` (`/api/reviews`): list (latest 50), `/:id`, `PATCH /:id/findings/:findingId` (persist dismiss, ownership enforced in one `updateMany`), `/:id/pr` (live GitHub PR details + "better than X%" percentile over the user's own reviews).
- `dashboard.ts` (`/api/dashboard`), `insights.ts` (`/api/analytics`, `/security`, `/pulls`, `/repos-overview`), `repoViews.ts` (`/api/repo-groups`, `/api/repo-analytics/:id`), `system.ts` (`/api/system/status`: db/redis/worker/AI/config booleans only). Aggregation is done in JS over the latest ~500 completed reviews.
- `/health` is unauthenticated. `/api/pulls` and `/api/repos-overview` currently have **no web caller** (the web nav has no Pull Requests page).

Conventions to keep:
- **Per-user isolation**: every query filters through `repository.userId = req.userId` (e.g. `{ pullRequest: { repository: { userId } } }`). Always guard `if (!req.userId)` first — Prisma silently ignores `undefined` filters and would return everyone's data. Foreign resources return **404** (not 403).
- Wrong password on account endpoints returns **400** `WRONG_PASSWORD`, not 401 (the web client logs out on any 401).
- Never log error objects from GitHub/OAuth calls (can contain tokens); log error code/name.
- Validate input with zod; login errors stay generic.
- `routes/*` re-declare small helpers (`requireUser`/`unauthorized`/`fail`, `average`, `topFiles`) per file — there is some duplication.

## Data model (`apps/api/prisma/schema.prisma`)

`User` (email unique, name?, passwordHash, githubId? unique, githubAccessToken/RefreshToken/TokenExpiresAt — tokens stored encrypted) → `Repository` (unique `[userId, githubRepoId]`, `webhookId?`) → `PullRequest` (unique `[repositoryId, number]`) → `Review` (status `queued|processing|completed|failed`, score + 4 category scores, summary, errorMessage, completedAt) → `Finding` (severity `critical|warning|suggestion|optimization`; category `security|bug|performance|quality|maintainability`; title, file, line?, description, recommendation, suggestedFix?, dismissed). `User.commentOnPrs` (default false) and `PullRequest.githubCommentId` support PR comments.. All FKs cascade on delete. Prisma client is the default `@prisma/client` (`src/prisma.ts` singleton); `.gitignore` mentions `src/generated/prisma/` but it is not used. Add migrations with `npx prisma migrate dev --name <x>`; schema changes need `prisma generate` and updates to the zod schema/web types where relevant.

## Frontend architecture (`apps/web/src`)

- **API access**: browser calls `/backend/*`, which `next.config.ts` rewrites to `${API_URL}/*`. Use `apiFetch<T>(path)` from `lib/api.ts` (adds Bearer token from `localStorage["codeguard_token"]`, throws `ApiError{code,status}`, clears token and redirects to `/login` on any 401 except `INVALID_CREDENTIALS`). `lib/useApi.ts` is a minimal GET hook returning `{data, error}`. No auth cookie/middleware: route protection is client-side in `app/(app)/layout.tsx` (redirects to `/login` if no token).
- **Routes** (`app/`): `/` → redirects `/reviews`; `/login` (combined login/register, split screen); `(app)` group with the sidebar shell: `/dashboard`, `/repositories`, `/reviews` (repos → PRs → reviews grouping), `/reviews/[id]` (score ring, diff viewer, AI comments, PR sidebar), `/analytics` and `/analytics/[id]` (per-repo), `/security`, `/integrations` (live system/GitHub status), `/settings` (profile, password, GitHub connect, data export, delete account; GitHub OAuth returns to `/settings?github=<result>`).
- **Components**: `ui.tsx` (PageHeader, Card, StatCard, Metric, RankedRow, ErrorBox, EmptyBox, BarRow), `charts.tsx` (TrendChart, DonutChart), `Sparkline`, `DiffViewer` (split/unified), `AiCommentsPanel`, `PrSidebar` (PR insights, file explorer, reviewers, labels, milestone).
- **lib**: `types.ts` (API shapes mirroring backend), `ui.ts` (severity/category styles+colors), `repos.ts` (`RepoGroup` types + `repoStats`), `useRepoCards.ts` (merges `/api/repo-groups` with live `/api/repositories`; GitHub failure only yields a note), `diff.ts` (patch parsing/pairing for the diff viewer), `format.ts` (`timeAgo`, `scoreTone`), `user.ts` (`displayName`, `initials`, `PROFILE_EVENT`).
- **Styling**: Tailwind utility classes inline, dark theme (`#070b14` bg, indigo→violet gradient accents, `border-white/10`). No component library, no charts library (hand-rolled SVG). Pages are mostly `"use client"` with `useEffect` data loading.
- The real nav is inline in `(app)/layout.tsx`. Default Next `public/*.svg` are unused. `npm run lint` has pre-existing `react-hooks/set-state-in-effect` errors (not in CI).
- Finding dismiss is saved server-side (optimistic update with rollback). Dismissed findings are still counted in dashboard/analytics aggregates.
- Settings → GitHub has the "comment on pull requests" toggle. `next.config.ts` sets basic security headers.

## Known limitations / security notes (from README + code)

Pre-encryption GitHub tokens stay plaintext until refreshed/reconnected; JWT in `localStorage`; in-memory rate limiter; OAuth scope `repo` is broad; no rate limit except login/register; only the first 300 PR files and truncated patches are reviewed; "Apply fix" copies text, CodeGuard never writes code to repos (it only posts the optional summary comment); PRs are processed for repos enabled from the dashboard, or legacy hand-made webhooks on repos owned by a linked user; no app Dockerfile or deployment yet (`docker-compose.yml` is dev Postgres+Redis only). Roadmap: Ask-CodeGuard chat, inline GitHub review comments, repo-aware context (RAG), hosting.

## Tests

Vitest in `apps/api/src`: `ai.test.ts` (reviewSchema), `lib/signature.test.ts`, `middleware/requireAuth.test.ts`, `lib/crypto.test.ts`, `lib/comment.test.ts`, `middleware/rateLimit.test.ts`, `routes/repositories.test.ts` (webhook enable/disable), `routes/reviews.test.ts` (route test pattern: mock `../prisma`, mount router, call with fetch). Add tests next to the file under test as `*.test.ts`. No DB integration tests and no web tests exist.

## Working agreements

- Match the existing style: double quotes, semicolons, 2-space indent, small route files, comments that explain *why*.
- Adding an API endpoint: add it to the right `routes/*.ts`, use `requireAuth`, scope by `req.userId`, follow the response envelope, mount it in `index.ts` if it's a new router, add the response type to `apps/web/src/lib/types.ts` or the page that uses it.
- Changing the AI output shape: update `ai.ts` prompt + `reviewSchema`, `worker.ts` persistence, Prisma schema/migration, and web types together.
- Commit style: conventional commits (`feat:`, `fix:`, ...). Only commit when asked.
