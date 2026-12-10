# CodeGuard AI — project guide for Claude

AI code review for GitHub pull requests. A GitHub webhook triggers a background job; an LLM (via OpenRouter) reviews the PR diff; results (score, findings, suggested fixes) are shown in a Next.js dashboard next to the diff. See [README.md](README.md) for the user-facing description and [DEPLOY.md](DEPLOY.md) for deployment.

## Status (as of 2026-12-11)

- The full pipeline works locally and was verified live: GitHub webhook → queue → worker → AI → dashboard (Rank_Pilot PR #2 scored 25/100 with 10 findings). All local dev accounts were deleted on 2026-12-11 (their GitHub webhooks removed first); the local database starts empty, so sign in with "Continue with GitHub". Never record credentials in this file.
- **Production-readiness work is done and tested** (API 72 vitest tests, web build, Docker images). Deploy target chosen: **Render** via `render.yaml` (free plan to start) using the all-in-one root `Dockerfile`.
- **Deployed 2026-12-11 on Render (free plan):** https://codeguard-mdv5.onrender.com (service `srv-dcdh5l142hec73c4p4p0`, Blueprint `codeguard-ai`, auto-deploys from `main`). Production currently uses the GitHub OAuth App **"CodeGuard AI (dev)"** (client ID `Ov23liTer8EO9paRKf83`), because the secret saved in Render belongs to that app; the app has two callbacks (`http://localhost:4000/auth/github/callback` and `https://codeguard-mdv5.onrender.com/backend/auth/github/callback`). The separate "CodeGuard AI" app (`Ov23livosRwU5p2AxBeF`) is unused: to switch to it, generate a new client secret there and put both its ID and secret in Render. Render auto-deploy has not fired on pushes since 2026-12-11: use Manual Deploy → Deploy latest commit. Repo made public the same day.
- Repo polish added 2026-12-11: MIT `LICENSE`, `SECURITY.md`, `CONTRIBUTING.md`, issue/PR templates, Dependabot, CI Docker job, rewritten README with Deploy-to-Render button. Dependabot is limited to grouped minor/patch updates (major bumps like Prisma 7 break CI).
- **One-click GitHub + UI overhaul (2026-12-11):** "Continue with GitHub" sign-in/sign-up, automatic reviews for every admin repo (`lib/repoSync.ts`), per-repo switch (`Repository.reviewsPaused`), re-run review, draft PRs skipped, live polling, new landing/login/app shell/command palette. 92 API tests. Next bumped to 16.4.6 (security advisories); remaining `npm audit` highs are inside the Prisma CLI and need Prisma 7.
- Not run end to end: the full `docker-compose.prod.yml` stack (needs a real domain for Caddy/HTTPS), real Resend email delivery, multiple real users.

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
cd apps/api && npx prisma generate            # after schema changes (fails with EPERM if the API/worker is running: stop it first)
npm run dev                                   # repo root: API (+ in-process worker) and web together (scripts/dev.js)
npm run dev:api / npm run dev:web             # or separately: API port 4000, web port 3000
npm run worker --workspace=api                # standalone worker (only with RUN_WORKER=false)
npm run typecheck / npm test / npm run build  # repo root shortcuts (API typecheck, API tests, API+web build)
cd apps/api && npx vitest run                 # tests
cd apps/api && npx tsc --noEmit               # typecheck API (includes tests)
cd apps/web && npm run build                  # CI builds web; `npm run lint` = eslint
```

Daily local routine: open Docker Desktop (Redis runs as container `codeguard-redis`), `npm run dev`, and `ngrok http 4000` when GitHub must reach the machine. After an ngrok restart its URL changes, so press "Enable reviews" again on each repo to update its webhook. Restart `npm run dev` after editing `.env` or regenerating Prisma.

CI ([.github/workflows/ci.yml](.github/workflows/ci.yml)): npm ci → prisma generate → API `tsc --noEmit` → API production compile (`tsconfig.build.json`) → API vitest → web build. Keep all green. Web has no tests.

Env vars (`apps/api/.env`, gitignored; templates: `apps/api/.env.example`, `.env.production.example`): required `DATABASE_URL`, `JWT_SECRET`, `REDIS_URL`, `GITHUB_CLIENT_ID`, `GITHUB_CLIENT_SECRET`, `GITHUB_WEBHOOK_SECRET`, `OPENROUTER_API_KEY`, `OPENROUTER_MODEL` (may be a comma-separated fallback list). Optional: `PORT` (4000), `FRONTEND_URL` (http://localhost:3000), `GITHUB_CALLBACK_URL` (http://localhost:4000/auth/github/callback), `PUBLIC_API_URL` (API's public address, used when creating webhooks; in dev auto-detected from a local ngrok at 127.0.0.1:4040), `TOKEN_ENCRYPTION_KEY` (defaults to `JWT_SECRET`; changing it makes stored GitHub tokens unreadable), `REVIEW_DAILY_LIMIT` (reviews per user per 24h, default 25), `RESEND_API_KEY`/`EMAIL_FROM` (password-reset email; without a key the link is only logged), `TRUST_PROXY`, `RUN_WORKER` (the API runs the worker in-process unless this is `false`). Web: `API_URL` (default http://localhost:4000). `config.ts` `checkEnv` exits at startup if `DATABASE_URL`/`JWT_SECRET`/`REDIS_URL` are missing. `docker-compose.yml` runs local dev Postgres+Redis. Never read/print/commit `.env`.

## Backend architecture (`apps/api/src`)

Review pipeline:
0. **Setup is automatic**: after GitHub is connected (`/auth/github/callback`, either mode) `syncInBackground(userId)` runs `lib/repoSync.ts`: lists `/user/repos`, and for every admin, non-archived repo without a webhook that the user has not turned off (`reviewsPaused`) calls `enableRepoReviews` (`lib/webhookSetup.ts`). The web shell calls `POST /api/repositories/sync` on load (server throttles to every 10 min unless `force`). One sync per user at a time. `User.autoReviewAll=false` stops it.
1. `routes/webhooks.ts` `POST /api/webhooks/github` — verifies HMAC (`lib/signature.ts`, constant-time over `req.rawBody`, captured in `index.ts` via `express.json({verify})`, 5mb limit). Handles only `pull_request` with action `opened|synchronize|reopened|ready_for_review`; draft PRs are skipped. Each delivery is deduplicated via Redis (`x-github-delivery`, 24h). It finds **every user who enabled the repo** (`Repository.webhookId` set for that `githubRepoId`; covers org repos), falling back to the repo owner's `githubId` for legacy hand-made webhooks, and per user upserts Repository + PullRequest and creates a `queued` Review (a **new Review row per push**) and enqueues a job carrying `userId`. `lib/quota.ts` enforces `REVIEW_DAILY_LIMIT`: over it, no job is queued and one failed review with a "Daily review limit" message is left per PR (those rows don't count toward the limit). Queue failure marks the review `failed`.
2. `queue.ts` — BullMQ queue `review-pr`, 3 attempts, exponential backoff 5s. `redis.ts` creates the shared ioredis connection (`maxRetriesPerRequest: null`).
3. `worker.ts` — concurrency 2. Sets `processing`, loads the user (by `userId`; old jobs by `ownerGithubId`), gets a valid token (`githubToken.ts` refreshes if <5 min left; GitHub refresh tokens are single-use, so it re-reads the user on refresh failure), fetches PR + files (`github.ts`, up to 300 files, paged), calls `ai.reviewPullRequest`, then saves review + findings in one `$transaction`. If `User.commentOnPrs`, it upserts one summary comment on the PR (`lib/comment.ts`, hidden marker + `PullRequest.githubCommentId`); comment failures never fail the review. Non-retryable problems (`AiConfigError`, GitHub auth) throw `UnrecoverableError`. The `failed` handler marks the Review `failed` only on the final attempt. SIGTERM/SIGINT close the worker gracefully.
4. `ai.ts` — OpenRouter chat completion (temp 0.2, 120s timeout). Prompt treats PR content as untrusted data (`<pull_request>` tags); `neutralize()` stops PR text from closing the wrapper tags. `OPENROUTER_MODEL` is a comma-separated list tried in order (`parseModels`); 404/429/5xx/invalid-JSON moves to the next model, while `AiConfigError{fatal}` (bad key, no credits) stops at once. Limits: 6000 chars/patch, 30000 total, 2000 for description. `extractJson` takes first `{` to last `}`; the result **must** pass `reviewSchema` (zod) or that model attempt fails. `reviewSchema` enums must stay in sync with the Prisma enums and web types.

HTTP routes (all JSON; success `{success:true,...}`, errors `{success:false,error:{code,message}}`; protected by `middleware/requireAuth.ts`, a Bearer JWT that sets `req.userId`/`req.email`):
- `auth.ts` (`/auth`): `POST register|login` (rate limited 20/15min/IP), GitHub OAuth (`GET /github` redirect, `/github/url`, `/github/status` (+ `activeRepos`, `pausedRepos`, `syncing`), `/github/callback`, `DELETE /github`) and **`GET /github/login`** ("Continue with GitHub": sets httpOnly nonce cookie `cg_oauth_nonce`, state `{mode:"login",nonce}`; callback checks the cookie, finds the user by `githubId`, else links by verified primary email (refuses if that email is linked to another GitHub user), else creates a user with `hasPassword:false`; redirects to `/auth/callback#token=...` (fragment, never sent to servers)). Connect state is `{mode:"connect",userId}` (old states without mode still work). OAuth `state` is a 10-min JWT. Scope `repo user:email`. Session JWT (`signSession`) lasts 7 days. GitHub tokens are encrypted with `lib/crypto.ts` (`enc:v1:` AES-GCM; legacy plaintext still readable) — always go through `encryptSecret`/`decryptSecret`, never read `githubAccessToken` directly.
- Password reset in `auth.ts`: `POST /forgot-password` (always 200, no account enumeration, 5/h/IP, email not awaited) and `POST /reset-password` (10/h/IP; single-use 1h token, only its sha256 is stored in `PasswordReset`; helpers `lib/passwordReset.ts`, mail via `lib/email.ts` using Resend's HTTP API).
- `account.ts` (`/api`): `GET/PATCH /me` (name, `commentOnPrs`, `autoReviewAll`; GET adds `usage {used,limit}`, `hasPassword`, `githubLogin`). Accounts with `hasPassword:false` set a password without the current one and confirm deletion by typing their email; `POST /me/password`, `GET /me/export`, `DELETE /me` (cascade deletes everything; best-effort removes our GitHub webhooks first).
- `repositories.ts` (`/api/repositories`): live GitHub proxy — repo list (20), PRs (20), PR files (50). Also `POST/DELETE /:owner/:repo/webhook` — "Enable/Turn off reviews": creates/updates/removes the GitHub webhook (server secret, `pull_request` events; needs repo admin; reuses an existing hook whose URL ends in `/api/webhooks/github`) and stores `Repository.webhookId`. Helpers in `lib/webhookSetup.ts` (`getPublicApiUrl`, `releaseWebhook` deletes the GitHub hook only when no other user still uses it). Owner/repo names are validated against `REPO_PART` before going into GitHub URLs.
- `reviews.ts` (`/api/reviews`): list (latest 50), `/:id`, `POST /:id/retry` (failed reviews only; claims the row atomically, resets `createdAt`, re-queues), `POST /:id/rerun` (new review of the same PR, reuses one already running, quota-checked), `PATCH /:id/findings/:findingId` (persist dismiss, ownership enforced in one `updateMany`), `/:id/pr` (live GitHub PR details + "better than X%" percentile over the user's own reviews).
- `dashboard.ts` (`/api/dashboard`; dismissed findings excluded from all aggregates), `insights.ts` (`/api/analytics`, `/security`, `/pulls`, `/repos-overview`), `repoViews.ts` (`/api/repo-groups` incl. `webhookEnabled`, `/api/repo-analytics/:id`), `system.ts` (`/api/system/status`: db/redis/worker/AI/config booleans only). Aggregation is done in JS over the latest ~500 completed reviews.
- `/health` is unauthenticated. `/api/pulls` and `/api/repos-overview` currently have **no web caller**.
- `index.ts`: security headers, global 600 req/min/IP limiter (webhooks exempt), JSON error handler, graceful shutdown, runs the worker in-process unless `RUN_WORKER=false`.

Conventions to keep:
- **Per-user isolation**: every query filters through `repository.userId = req.userId` (e.g. `{ pullRequest: { repository: { userId } } }`). Always guard `if (!req.userId)` first — Prisma silently ignores `undefined` filters and would return everyone's data. Foreign resources return **404** (not 403).
- Wrong password on account endpoints returns **400** `WRONG_PASSWORD`, not 401 (the web client logs out on any 401).
- Never log error objects from GitHub/OAuth calls (can contain tokens); log error code/name.
- Validate input with zod; login errors stay generic.
- `routes/*` re-declare small helpers (`requireUser`/`unauthorized`/`fail`, `average`, `topFiles`) per file — there is some duplication.

## Data model (`apps/api/prisma/schema.prisma`)

`User` (email unique, name?, passwordHash, `hasPassword` default true, githubId? unique, `githubLogin?`, githubAccessToken/RefreshToken/TokenExpiresAt — stored encrypted, `commentOnPrs` default false, `autoReviewAll` default true, `lastRepoSyncAt?`) → `Repository` (unique `[userId, githubRepoId]`, `webhookId?`, `reviewsPaused` default false, indexed `githubRepoId`) → `PullRequest` (unique `[repositoryId, number]`, `githubCommentId?`) → `Review` (status `queued|processing|completed|failed`, score + 4 category scores, summary, errorMessage, completedAt) → `Finding` (severity `critical|warning|suggestion|optimization`; category `security|bug|performance|quality|maintainability`; title, file, line?, description, recommendation, suggestedFix?, `dismissed`). `PasswordReset` (userId, unique `tokenHash`, expiresAt, usedAt). All FKs cascade on delete. Prisma client is the default `@prisma/client` (`src/prisma.ts` singleton). Migrations are in `prisma/migrations/` (10 so far; the latest is `auto_reviews`). Add with `npx prisma migrate dev --name <x>`; schema changes need `prisma generate` and updates to the zod schema/web types where relevant. `prisma generate` needs `DATABASE_URL` set even though it never connects (CI and the Dockerfile use a placeholder).

## Frontend architecture (`apps/web/src`)

- **API access**: browser calls `/backend/*`, which `next.config.ts` rewrites to `${API_URL}/*` (baked in at build time). It also rewrites `/api/webhooks/github` so one public domain can serve GitHub's webhooks. Use `apiFetch<T>(path)` from `lib/api.ts` (adds Bearer token from `localStorage["codeguard_token"]`, throws `ApiError{code,status}`, clears token and redirects to `/login` on any 401 except `INVALID_CREDENTIALS`). `lib/useApi.ts` is a minimal GET hook. No auth cookie/middleware: route protection is client-side in `app/(app)/layout.tsx`.
- **Routes** (`app/`): `/` landing page (logged-in users go to `/dashboard`); `/auth/callback` stores the token from the URL fragment after GitHub sign-in; public: `/login` ("Continue with GitHub" first, email login/register, `?error=` codes from the API, `?mode=register`), `/forgot-password`, `/reset-password?token=`, `/privacy`; `(app)` group with the sidebar shell: `/dashboard`, `/repositories` (cards with **Enable reviews / Turn off reviews**), `/reviews` (repos → PRs → reviews grouping), `/reviews/[id]` (score ring, category donut, diff viewer, AI comments, PR sidebar, **Retry review** on failures), `/analytics` and `/analytics/[id]`, `/security`, `/integrations`, `/settings` (profile, password, GitHub tab with PR-comment toggle and "Turn on reviews" help, data export, delete account; `?tab=github` opens a tab; OAuth returns to `/settings?github=<result>`).
- **Shell/state**: `(app)/layout.tsx` wraps pages in `SessionProvider` (`lib/session.tsx`: profile, GitHub status, `syncRepos`, `connectGithub`, polls while the server is syncing; `usePolling(fn, ms)` refreshes only while the tab is visible). Sidebar with GitHub card + daily usage meter, header with user menu, `CommandPalette` (Ctrl+K). Toasts: `toast.success/error/info` from `lib/toast.ts`, rendered by `Toaster` in the root layout. Icons: `components/Icon.tsx` (`Icon`, `GithubMark`, `Logo`). Fonts Inter + JetBrains Mono via `next/font`; animations/skeleton/grid utilities in `globals.css`.
- **Components**: `Onboarding` (3-step dashboard checklist), `ProductPreview` (static illustrative review on login/landing), `ui.tsx` (PageHeader, Card, StatCard, Metric, RankedRow, ErrorBox, EmptyBox, BarRow), `charts.tsx` (TrendChart, DonutChart), `Sparkline`, `DiffViewer`, `AiCommentsPanel`, `PrSidebar`, `AuthShell` (centred card + shared input/button classes for the public account pages).
- **lib**: `types.ts` (API shapes mirroring backend), `ui.ts` (severity/category styles+colors), `repos.ts` (`RepoGroup` types + `repoStats`), `useRepoCards.ts` (merges `/api/repo-groups` with live `/api/repositories`; returns `reload`), `diff.ts`, `format.ts` (`timeAgo`, `scoreTone`, `formatDuration`), `user.ts` (`Profile`, `displayName`, `initials`, `PROFILE_EVENT`).
- **Styling**: Tailwind utility classes inline, dark theme (`#070b14` bg, indigo→violet gradient accents, `border-white/10`). No component library, no charts library (hand-rolled SVG). Pages are mostly `"use client"` with `useEffect` data loading.
- The real nav is inline in `(app)/layout.tsx`. Default Next `public/*.svg` are unused;  `npm run lint` has pre-existing `react-hooks/set-state-in-effect` errors (not in CI). In `next dev`, a page's first visit compiles it and looks "stuck" for several seconds — not a bug.
- Finding dismiss is saved server-side (optimistic update with rollback). Dismissed findings are still counted in dashboard/analytics aggregates.

## Deployment

**Render (chosen host):** `render.yaml` Blueprint = one free web service built from the root `Dockerfile` (all-in-one: `scripts/start.js` runs `prisma migrate deploy`, then the API+worker on internal port 4000 and the Next standalone server on `$PORT`; the web process gets no secrets) + free Postgres + free Key Value (`noeviction`). Public URLs come from `RENDER_EXTERNAL_URL` via `apps/api/src/lib/urls.ts` (explicit `FRONTEND_URL`/`GITHUB_CALLBACK_URL`/`PUBLIC_API_URL` win). Health check `/backend/health`. Free web services sleep after 15 min (GitHub webhooks time out at 10s, so the first event after idle can be missed); free Postgres expires after 30 days. `next.config.ts` uses `output: "standalone"` only when `NEXT_STANDALONE=1` (set in Dockerfiles). `prisma` CLI is a runtime dependency (needed for `migrate deploy`).

`apps/api/Dockerfile` and `apps/web/Dockerfile` (multi-stage, non-root, web uses standalone output) build from the repo root (the web one takes build arg `API_URL`). `docker-compose.prod.yml` + `Caddyfile` = single-server deploy with automatic HTTPS; the web app is the only public service (it proxies `/backend/*` and the webhook to the API). The API container runs `prisma migrate deploy` then `node dist/index.js` (worker inside). API scripts: `npm run build -w api` (prisma generate + `tsc -p tsconfig.build.json`, tests excluded), `npm start -w api`. Guide, troubleshooting table and managed-hosting (Render/Railway/Fly) variant: `DEPLOY.md`. Run **one** API instance (the rate limiter is in memory).

## Tests

Vitest in `apps/api/src` (72 tests, incl. `lib/urls.test.ts`): `ai.test.ts` (schema + prompt injection), `ai.fallback.test.ts`, `lib/signature|crypto|comment|passwordReset.test.ts`, `middleware/requireAuth|rateLimit.test.ts`, `routes/repositories.test.ts` (webhook enable/disable), `routes/webhooks.test.ts` (signature, multi-user, daily limit), `routes/auth.test.ts` (password reset), `routes/reviews.test.ts` (dismiss, retry). Route-test pattern: mock `../prisma` (and `axios`/queue as needed), mount the router on an express app, call with `fetch`; use `vi.hoisted` for mocks referenced inside `vi.mock` factories. Add tests next to the file under test. No DB integration tests and no web tests exist.

## Decisions made (and why)

- **Improve, don't rewrite**: keep the existing Express/Prisma/BullMQ/Next structure; add no dependencies unless essential (rate limiter, security headers, email, dev runner and webhook setup are all hand-written; Resend is called over plain HTTP).
- **Security**: GitHub tokens encrypted at rest (AES-GCM keyed from env, legacy plaintext still read); the cross-user "better than X%" leak fixed; reset tokens stored hashed and single-use; forgot-password never reveals whether an email exists; PR text is neutralized before entering the prompt; every ownership check is one atomic query.
- **Fewer moving parts locally**: the API runs the worker in-process by default; root `npm run dev` starts API+web; daily routine is Docker Desktop + `npm run dev` + ngrok.
- **Webhooks are created by CodeGuard** ("Enable reviews"), using one server-wide `GITHUB_WEBHOOK_SECRET` that users never see; an existing matching hook is reused; a hook shared by several users is only deleted when the last user turns it off. Production uses one public domain (web proxies the webhook).
- **AI cost control**: per-user daily limit that fails visibly (not silently); model fallback list; fatal config errors stop immediately instead of retrying.
- **PR comments are opt-in** (default off): one summary comment, edited on every push.
- **Failed reviews are never auto-rerun**; users press Retry (which resets `createdAt` so timings stay sensible).
- **Honest about data use**: `/privacy` and a login-page note state that PR code is sent to an AI provider.
- **Deferred on purpose** (not forgotten): email verification at sign-up, `httpOnly` cookie auth, Redis-backed rate limiting, narrowing the `repo` OAuth scope.

## Next steps

1. **Deploy** on Render: follow the Render section of `DEPLOY.md` (no domain needed). Otherwise needs a production GitHub OAuth App (callback `https://DOMAIN/backend/auth/github/callback`), an OpenRouter key with credit and ≥2 models in `OPENROUTER_MODEL`, a Resend key (otherwise nobody receives reset emails), strong random secrets. Commit/push the uncommitted work first. Then verify: `/backend/health`, register, connect GitHub, Enable reviews, open a PR, check Recent Deliveries on GitHub.
2. **Soon after launch**: exclude dismissed findings from dashboard/analytics counts; show the user their daily review usage; email verification at sign-up; move the JWT to an `httpOnly` cookie; Redis-backed rate limiter if running more than one instance; DB backups; error monitoring (e.g. Sentry); list more than 20 repos on the Repositories page.
3. **Product roadmap**: inline per-line GitHub review comments, "Ask CodeGuard" chat about a PR, repo-aware context (RAG), a Pull Requests page (the `/api/pulls` and `/api/repos-overview` endpoints already exist), plans/billing, GitHub App instead of the broad `repo` OAuth scope (also fixes org approval friction).
4. **Quality**: add web tests (component + a Playwright smoke test), a DB integration test of the webhook→worker path, fix the pre-existing `react-hooks/set-state-in-effect` lint errors and add lint to CI, de-duplicate the per-route helpers.

## Known limitations

Pre-encryption GitHub tokens stay plaintext until refreshed/reconnected; JWT in `localStorage`; in-memory rate limiter (per instance); OAuth scope `repo` is broad and org repos may need the org to approve the OAuth app; only the first 300 PR files and truncated patches (30k chars) are reviewed; "Apply fix" only copies text, CodeGuard never writes code to repos; no email verification; free OpenRouter models are rate limited and get retired.

## Working agreements

- Match the existing style: double quotes, semicolons, 2-space indent, small route files, comments that explain *why*.
- Adding an API endpoint: add it to the right `routes/*.ts`, use `requireAuth`, scope by `req.userId`, follow the response envelope, mount it in `index.ts` if it's a new router, add the response type to `apps/web/src/lib/types.ts` or the page that uses it, and add a route test.
- Changing the AI output shape: update `ai.ts` prompt + `reviewSchema`, `worker.ts` persistence, Prisma schema/migration, and web types together.
- Schema change checklist: edit `schema.prisma`, add a migration folder (`migrate dev`, or hand-write SQL and `migrate deploy`), `prisma generate`, then restart the dev server.
- Commit style: conventional commits (`feat:`, `fix:`, ...). Only commit or push when asked.
- Environment notes: the owner is on Windows and types commands in **cmd** in the VS Code terminal (not PowerShell/bash) — give cmd-compatible commands (`set VAR=value`, no `\$`). The Bash tool is Git Bash; long multi-heredoc commands (especially with Python) can fail to parse, so write scripts/files with the Write tool and run them. Don't rewrite files with `open(p,"w")` before the content is built (a failed script truncated a file once). Keep answers to the owner short and direct; they want exact commands, not explanations.
