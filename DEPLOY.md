# Deploying CodeGuard AI

Three ways:

- **Render** (recommended): one click, no server and no domain needed.
- **Option A**: your own server with Docker Compose and automatic HTTPS.
- **Option B**: any other managed host, with the separate API and web Dockerfiles.

## What you need before you start

- A **GitHub OAuth App**: GitHub → Settings → Developer settings → OAuth Apps → New.
  - Homepage URL: `https://YOUR_DOMAIN`
  - Authorization callback URL: `https://YOUR_DOMAIN/backend/auth/github/callback`
  - Keep the Client ID and generate a Client Secret.
  - On Render, `YOUR_DOMAIN` is the `xxx.onrender.com` address you get in step 2 below.
- An **OpenRouter** API key (https://openrouter.ai). Free models work for testing but are rate
  limited and get retired; for real users add credit and list a paid model first.
- Optional but recommended: a **Resend** API key (https://resend.com) so password-reset emails
  really get sent. Without it, reset links only appear in the API log.

## Render (one click)

`render.yaml` creates one web service (the web app, API and review worker in one container,
built from the root `Dockerfile`), a PostgreSQL database and Redis. `JWT_SECRET` and
`GITHUB_WEBHOOK_SECRET` are generated for you, and the app derives its own public URLs from
`RENDER_EXTERNAL_URL`, so there is nothing to wire up.

1. Sign in at https://render.com with GitHub and give Render access to this repository.
2. Open https://render.com/deploy?repo=https://github.com/keenoy009/codeguard-ai
   (or Dashboard → **New → Blueprint** → pick the repository). Fill in `OPENROUTER_API_KEY`;
   leave the GitHub values empty for now if you have no OAuth App yet. Press **Deploy**.
3. When the service is live, copy its URL (e.g. `https://codeguard-xxxx.onrender.com`) and create
   the GitHub OAuth App with the callback `https://codeguard-xxxx.onrender.com/backend/auth/github/callback`.
4. In Render → the `codeguard` service → **Environment**, set `GITHUB_CLIENT_ID` and
   `GITHUB_CLIENT_SECRET` and save (Render redeploys).
5. Check `https://codeguard-xxxx.onrender.com/backend/health` says `{"status":"ok"}`.

Every push to `main` redeploys automatically.

**About the free plan:** the free web service sleeps after 15 minutes without traffic and takes
about a minute to wake up. GitHub gives up on a webhook after 10 seconds, so the first pull request
event after a quiet period can be missed (redeliver it from the repo's Settings → Webhooks →
Recent Deliveries). The free database is deleted after 30 days unless upgraded. For real use,
switch the web service to **Starter** and the database to a paid plan in the Render dashboard.

## Option A: one server with Docker Compose

You need a server with Docker (any small VPS: 2 GB RAM is enough) and a **domain name**
pointing at it.

```bash
git clone https://github.com/keenoy009/codeguard-ai.git
cd codeguard-ai
cp .env.production.example .env.production
```

Edit `.env.production`. Make secrets with `openssl rand -hex 32` (use a different value for
`POSTGRES_PASSWORD`, `JWT_SECRET` and `GITHUB_WEBHOOK_SECRET`). Then:

```bash
docker compose -f docker-compose.prod.yml --env-file .env.production up -d --build
```

This starts Postgres, Redis, the API (it applies database migrations and runs the review
worker itself), the web app, and Caddy, which gets the HTTPS certificate for your domain.
Open `https://YOUR_DOMAIN`.

Check it is healthy:

```bash
docker compose -f docker-compose.prod.yml ps          # api should say "healthy"
docker compose -f docker-compose.prod.yml logs -f api # live API and worker log
curl https://YOUR_DOMAIN/backend/health               # {"status":"ok"}
```

Update to a new version:

```bash
git pull
docker compose -f docker-compose.prod.yml --env-file .env.production up -d --build
```

Back up the database (do this on a schedule):

```bash
docker compose -f docker-compose.prod.yml exec -T postgres pg_dump -U codeguard codeguard > backup.sql
```

## Option B: managed hosting (Render, Railway, Fly.io, ...)

Create four things and wire them together:

1. **PostgreSQL** and **Redis** (use the host's managed ones). Copy their connection URLs.
2. **API service** from `apps/api/Dockerfile`. Build context: the repository root.
   Environment: everything in `apps/api/.env.example`, plus
   `PUBLIC_API_URL=https://<the API's public URL>`, `FRONTEND_URL=https://<the web app's URL>`,
   `GITHUB_CALLBACK_URL=https://<the API's public URL>/auth/github/callback`, `TRUST_PROXY=1`.
   Health check path: `/health`. The container runs migrations on start.
3. **Web service** from `apps/web/Dockerfile`, same build context. Set the build argument
   `API_URL=https://<the API's public URL>` (it is baked in at build time, so rebuild if it changes).
4. In the GitHub OAuth App, use the API's callback URL from step 2.

Run exactly **one** API instance unless you set `RUN_WORKER=false` on the extra ones (the
login rate limiter is in memory, so it is per instance).

## After it is running

1. Open the site, **create your account**, go to Settings → **connect GitHub**.
2. Go to **Repositories** → **Enable reviews** on a repo. CodeGuard creates the GitHub webhook
   by itself (you need admin access to the repo).
3. Open a pull request in that repo. The review appears under **Reviews**.

## Costs and limits to know about

- Every review calls the AI provider, using **your** key. `REVIEW_DAILY_LIMIT` (default 25) caps
  reviews per user per 24 hours. Lower it if you are worried about cost.
- Only the first 30,000 characters of a diff (300 files at most) are sent to the AI.
- The privacy page (`/privacy`) tells users their pull request code is sent to an AI provider.
  Read it and adjust the wording to match your own terms before you invite people.

## Troubleshooting

| Symptom | Likely cause |
|---|---|
| Review says "AI model ... was not found" | A model in `OPENROUTER_MODEL` was retired. List several, comma separated. |
| Review says "rejected OPENROUTER_API_KEY" or "out of credits" | Check the key and your OpenRouter balance. |
| "Enable reviews" says the server does not know its public address | `PUBLIC_API_URL` is not set. |
| Enable reviews says admin access is needed | That GitHub account is not an admin of the repo. |
| PRs create no review | Repo → Settings → Webhooks → Recent Deliveries. 401 means the secret differs from `GITHUB_WEBHOOK_SECRET`; a timeout means the URL is not reachable. |
| Login works but GitHub connect fails | The OAuth App callback URL does not match `GITHUB_CALLBACK_URL`. |
| Everyone's reviews fail with "Could not queue review job" | The API cannot reach Redis (`REDIS_URL`). |
