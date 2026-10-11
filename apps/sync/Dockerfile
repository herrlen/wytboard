# syntax=docker/dockerfile:1
# Build-Kontext: Repo-Root (docker build -f apps/sync/Dockerfile .)
FROM node:24-alpine AS base
RUN npm install -g pnpm@10.33.2 turbo@2.11.7

FROM base AS pruner
WORKDIR /repo
COPY . .
RUN turbo prune @wytboard/sync --docker

FROM base AS builder
WORKDIR /repo
COPY --from=pruner /repo/out/json/ .
RUN --mount=type=cache,id=pnpm,target=/root/.local/share/pnpm/store pnpm install --frozen-lockfile
COPY --from=pruner /repo/out/full/ .
# turbo prune übernimmt keine Root-Konfiguration außerhalb der Pakete
COPY tsconfig.base.json ./
RUN turbo run build --filter=@wytboard/sync
# Nur Produktionsabhängigkeiten, Workspace-Pakete werden hineinkopiert
RUN pnpm --filter @wytboard/sync deploy --prod --legacy /prod

FROM node:24-alpine AS runner
WORKDIR /app
ARG GIT_SHA=dev
ENV GIT_SHA=$GIT_SHA
ENV NODE_ENV=production PORT=3001
COPY --from=builder --chown=node:node /prod ./
USER node
EXPOSE 3001
HEALTHCHECK --interval=30s --timeout=5s --start-period=10s --retries=3 \
  CMD wget -qO- http://127.0.0.1:3001/health || exit 1
CMD ["node", "dist/index.js"]
