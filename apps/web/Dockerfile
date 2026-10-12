# syntax=docker/dockerfile:1
# Build-Kontext: Repo-Root (docker build -f apps/web/Dockerfile .)
FROM node:24-alpine AS base
RUN npm install -g pnpm@10.33.2 turbo@2.11.7
ENV NEXT_TELEMETRY_DISABLED=1

FROM base AS pruner
WORKDIR /repo
COPY . .
RUN turbo prune @wytboard/web --docker

FROM base AS builder
WORKDIR /repo
COPY --from=pruner /repo/out/json/ .
RUN --mount=type=cache,id=pnpm,target=/root/.local/share/pnpm/store pnpm install --frozen-lockfile
COPY --from=pruner /repo/out/full/ .
# turbo prune übernimmt keine Root-Konfiguration außerhalb der Pakete
COPY tsconfig.base.json ./
# NEXT_PUBLIC_* wird beim Build eingebettet
ARG NEXT_PUBLIC_SYNC_URL=wss://sync.wytboard.com
ENV NEXT_PUBLIC_SYNC_URL=$NEXT_PUBLIC_SYNC_URL
RUN turbo run build --filter=@wytboard/web
# Migrationsprogramm mit eigenen Produktionsabhängigkeiten (drizzle-orm, postgres)
RUN pnpm --filter @wytboard/db deploy --prod --legacy /migrate

FROM node:24-alpine AS runner
WORKDIR /app
ARG GIT_SHA=dev
ENV GIT_SHA=$GIT_SHA
ENV NODE_ENV=production NEXT_TELEMETRY_DISABLED=1 PORT=3000 HOSTNAME=0.0.0.0
# Die Board-Seiten lesen die Sync-Adresse zur Laufzeit (Env überschreibt diesen Standard)
ARG NEXT_PUBLIC_SYNC_URL=wss://sync.wytboard.com
ENV NEXT_PUBLIC_SYNC_URL=$NEXT_PUBLIC_SYNC_URL
COPY --from=builder --chown=node:node /repo/apps/web/.next/standalone ./
COPY --from=builder --chown=node:node /repo/apps/web/.next/static ./apps/web/.next/static
COPY --from=builder --chown=node:node /repo/apps/web/public ./apps/web/public
COPY --from=builder --chown=node:node /migrate /migrate
# Uploads und Vorschaubilder (Volume `assets`). Leere Volumes übernehmen Besitzer und Rechte des
# Verzeichnisses im Image – so kann der Nutzer `node` schreiben.
RUN mkdir -p /data/assets && chown node:node /data/assets
ENV ASSETS_DIR=/data/assets
USER node
EXPOSE 3000
HEALTHCHECK --interval=30s --timeout=5s --start-period=20s --retries=3 \
  CMD wget -qO- http://127.0.0.1:3000/health || exit 1
# Erst offene Migrationen anwenden, dann den Server starten
CMD ["sh", "-c", "node /migrate/dist/migrate.js && exec node apps/web/server.js"]
