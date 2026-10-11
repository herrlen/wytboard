# Changelog

## Sprint 1 – Auth, Workspaces, Dashboard (2026-10-11)

- Anmeldung per Magic Link (Better Auth 1.7, Token gehasht, 15 min gültig), Google-Login vorbereitet (aktiv, sobald `GOOGLE_CLIENT_ID/SECRET` gesetzt sind)
- Session-Cookie live auf `.wytboard.com` (`COOKIE_DOMAIN`)
- Onboarding: Name und erster Workspace, weitere Workspaces über das Workspace-Menü
- Dashboard: Kacheln/Liste, Board anlegen, umbenennen, verschieben, Papierkorb mit Wiederherstellen und endgültigem Löschen, Ordner, Favoriten, Suche
- Mitglieder: Einladung per E-Mail (7 Tage gültig, Token gehasht), Rollen Owner/Admin/Mitglied/Gast, letzter Owner geschützt; Gäste sehen nur
- `/b/[id]` als Platzhalter mit Rechteprüfung (Canvas ab Sprint 2a)
- Mandantentrennung: Abfrageschicht in `packages/db`, jede Funktion mit `workspaceId`; zusammengesetzte Fremdschlüssel `(id, workspace_id)`; Nicht-Mitglieder bekommen 404
- Board-Limit Free (3) aus `limits.ts`, gegen parallele Anfragen gesperrt
- Mail über nodemailer: lokal Mailpit, live `no-reply@wytboard.com` über mittwald (`mail.agenturserver.de:465`)
- Migrationen laufen beim Start des web-Containers; `/health` zeigt die Version (Git-Stand)
- Tests: 13 DB-Tests gegen echte Postgres (Mandantentrennung, Fremdschlüssel, Limit, Papierkorb, Einladungen), E2E-Ablauf mit echter Magic-Link-Mail über Mailpit; CI mit Postgres und Mailpit

Neue Abhängigkeiten: `better-auth` (im Stack vorgesehen), `nodemailer` (SMTP), `zod` jetzt auch direkt in `apps/web` (war schon über `packages/shared` im Bundle).

Offen:
- Google-Login: OAuth-Client in der Google Cloud Console anlegen (Len)
- Papierkorb nach 30 Tagen automatisch leeren (`purgeTrash` ist da, Cronjob fehlt)
- Rate-Limit für Magic Links liegt im Speicher einer Instanz; ab mehreren Instanzen nach Redis

## Sprint 0 – Fundament & Hosting (2026-10-11)

- Monorepo mit pnpm Workspaces und Turborepo: `apps/web`, `apps/sync`, `packages/shared`, `packages/db`
- Web: Next.js 16 mit Host-Routing über `proxy.ts` (Nachfolger von `middleware.ts`):
  `localhost`/`wytboard.com` → Marketing, `app.localhost`/`app.wytboard.com` → App
- Design-Tokens in `apps/web/src/styles/tokens.css`, Tailwind-v4-Mapping, ESLint-Regel gegen Hex-Werte in Komponenten
- Platzhalter: Marketing „bald verfügbar“, App-Login; Texte in `messages/de.json`
- Sync: HTTP `/health`, WebSocket `/echo` mit Heartbeat (nur für den Hosting-Spike)
- Shared: Plan-Limits (`limits.ts`), Rollen, Env-Schemas mit Zod
- DB: Drizzle mit postgres.js, noch leeres Schema
- Docker: Multi-Stage-Images (node:24-alpine, Nutzer `node`, Healthchecks), `docker-compose.yml` mit Postgres 16 und Redis 7
- CI: Format, Lint, Typecheck, Unit-Tests, Build, Playwright-Smoke; Images nach GHCR bei Push auf `main`
- `docs/DEPLOYMENT.md` für mittwald (mStudio und `mw`-CLI), `deploy/compose.mittwald.yml`

Entscheidungen:
- TypeScript 6.0 statt 7.0, weil typescript-eslint 8.71 nur `<6.1` unterstützt
- Playwright-Tests auf Port 3100, damit lokal laufende Dienste auf 3000 nicht stören

Live auf mittwald (2026-10-11):
- Stack `wytboard` mit web, sync, Postgres 16 und Redis 7. `wytboard.com`, `app.wytboard.com` und `sync.wytboard.com` mit SSL
- `www.wytboard.com`, `wytboard.de` und `www.wytboard.de` leiten mit 301 auf `https://wytboard.com` und behalten den Pfad
- WebSocket-Spike: Upgrade ok, kein Leerlauf-Timeout, aber zeitweise gleichzeitige Abbrüche durch den Ingress (Details in DEPLOYMENT.md §5)

Offen für Sprint 1 / Len:
- Sync-Client in Sprint 3 mit automatischem Neuverbinden. WebSocket-Langzeittest und Nachfrage bei mittwald
- Entscheidung 2026-10-11: eigene Canvas-Engine statt tldraw (ADR-001), Sprint 2 aufgeteilt in 2a/2b
- GHCR-Token erneuern (stand im Sitzungsverlauf)
