# API + review worker. Build from the REPO ROOT:
#   docker build -f apps/api/Dockerfile -t codeguard-api .
FROM node:22-slim AS base
# Prisma's engine needs OpenSSL
RUN apt-get update -y && apt-get install -y --no-install-recommends openssl ca-certificates \
    && rm -rf /var/lib/apt/lists/*
WORKDIR /app

# ---- compile TypeScript (needs dev dependencies) ----
FROM base AS build
COPY package.json package-lock.json ./
COPY apps/api/package.json apps/api/
COPY apps/web/package.json apps/web/
RUN npm ci --workspace=api --no-audit --no-fund
COPY apps/api apps/api
# prisma generate only needs the variable to exist; it never connects. The real URL is set at runtime.
RUN DATABASE_URL=postgresql://build:build@localhost:5432/build npm run build --workspace=api

# ---- production dependencies only ----
FROM base AS deps
COPY package.json package-lock.json ./
COPY apps/api/package.json apps/api/
COPY apps/web/package.json apps/web/
COPY apps/api/prisma apps/api/prisma
RUN npm ci --workspace=api --omit=dev --no-audit --no-fund \
    && cd apps/api && DATABASE_URL=postgresql://build:build@localhost:5432/build npx prisma generate \
    && npm cache clean --force

# ---- runtime ----
FROM base AS runtime
ENV NODE_ENV=production
ENV PORT=4000
# --chown on COPY instead of a later `chown -R`, which would store every file twice
COPY --from=deps --chown=node:node /app /app
COPY --from=build --chown=node:node /app/apps/api/dist /app/apps/api/dist
USER node
EXPOSE 4000

WORKDIR /app/apps/api
# Apply pending database migrations, then start the API (the review worker runs inside it)
CMD ["sh", "-c", "npx prisma migrate deploy && node dist/index.js"]
