# Web dashboard. Build from the REPO ROOT:
#   docker build -f apps/web/Dockerfile --build-arg API_URL=https://your-api -t codeguard-web .
FROM node:22-slim AS build
WORKDIR /app
ENV NEXT_TELEMETRY_DISABLED=1

COPY package.json package-lock.json ./
COPY apps/api/package.json apps/api/
COPY apps/web/package.json apps/web/
RUN npm ci --workspace=web --no-audit --no-fund

COPY apps/web apps/web

# Where the API lives, as seen from this container. Next.js bakes the /backend proxy
# rule in at build time, so it is a build argument.
ARG API_URL=http://api:4000
ENV API_URL=$API_URL
# Standalone output: a small server.js with only the files it needs (no full node_modules)
RUN NEXT_STANDALONE=1 npm run build --workspace=web

FROM node:22-slim AS runtime
WORKDIR /app
ENV NODE_ENV=production NEXT_TELEMETRY_DISABLED=1 PORT=3000 HOSTNAME=0.0.0.0
COPY --from=build --chown=node:node /app/apps/web/.next/standalone ./
COPY --from=build --chown=node:node /app/apps/web/.next/static ./apps/web/.next/static
COPY --from=build --chown=node:node /app/apps/web/public ./apps/web/public
USER node
EXPOSE 3000
CMD ["node", "apps/web/server.js"]
