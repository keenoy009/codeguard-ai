# All-in-one image: the web app (public, on $PORT) plus the API and review worker (internal,
# port 4000) in one container. Used by render.yaml; handy for any host that runs one container.
#   docker build -t codeguard .
# For separate API and web containers, see apps/api/Dockerfile and apps/web/Dockerfile.

FROM node:25-slim AS base
# Prisma's engine needs OpenSSL
RUN apt-get update -y && apt-get install -y --no-install-recommends openssl ca-certificates \
    && rm -rf /var/lib/apt/lists/*
WORKDIR /app
ENV NEXT_TELEMETRY_DISABLED=1

# ---- build both apps (all dependencies, including dev tools) ----
FROM base AS build
COPY package.json package-lock.json ./
COPY apps/api/package.json apps/api/
COPY apps/web/package.json apps/web/
RUN npm ci --no-audit --no-fund
COPY apps/api apps/api
COPY apps/web apps/web
# prisma generate only needs the variable to exist; it never connects
RUN DATABASE_URL=postgresql://build:build@localhost:5432/build npm run build --workspace=api
# The web app forwards /backend/* and the GitHub webhook to the API inside this container
RUN API_URL=http://127.0.0.1:4000 NEXT_STANDALONE=1 npm run build --workspace=web

# ---- API runtime dependencies only ----
FROM base AS api-deps
COPY package.json package-lock.json ./
COPY apps/api/package.json apps/api/
COPY apps/web/package.json apps/web/
COPY apps/api/prisma apps/api/prisma
RUN npm ci --workspace=api --omit=dev --no-audit --no-fund \
    && cd apps/api && DATABASE_URL=postgresql://build:build@localhost:5432/build npx prisma generate \
    && npm cache clean --force

# ---- final image ----
FROM base AS runtime
ENV NODE_ENV=production
COPY --from=api-deps --chown=node:node /app /app
COPY --from=build --chown=node:node /app/apps/api/dist /app/apps/api/dist
COPY --from=build --chown=node:node /app/apps/web/.next/standalone /web
COPY --from=build --chown=node:node /app/apps/web/.next/static /web/apps/web/.next/static
COPY --from=build --chown=node:node /app/apps/web/public /web/apps/web/public
COPY --chown=node:node scripts/start.js /app/scripts/start.js
USER node
ENV PORT=3000
EXPOSE 3000
CMD ["node", "/app/scripts/start.js"]
