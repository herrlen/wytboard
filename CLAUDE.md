# CLAUDE.md – wytboard

Kontextdatei für Claude Code. Liegt im Repo-Root und wird in jeder Session gelesen.

## Was ist das?
Kollaboratives Online-Whiteboard in Miro-Qualität („wytboard“), gehostet in Deutschland auf mittwald.
Details: `docs/KONZEPT.md` · Reihenfolge: `docs/SPRINTPLAN.md` · Deployment: `docs/DEPLOYMENT.md`

## Domains
- `wytboard.com` Marketing · `app.wytboard.com` App (MCP unter `/mcp`, ADR-008) · `sync.wytboard.com` WebSocket
- `wytboard.de` + `www.*` → 301 auf `https://wytboard.com`

## Stack
pnpm + Turborepo · Next.js App Router · TypeScript strict · Tailwind · **eigene Canvas-Engine** (`packages/canvas`, Canvas2D) · Yjs für Multiplayer · PostgreSQL 16 + Drizzle · Redis · Better Auth (Magic Link + Google) · Zod · Vitest + Playwright · Docker auf mittwald Container-Hosting

## Struktur
```
apps/web        Next.js (Marketing + App, Host-Routing via src/proxy.ts – Next 16, früher middleware)
apps/sync       WebSocket-Sync-Server (ein Yjs-Dokument pro Board)
apps/web/src/mcp  MCP-Server als Route /mcp der Web-App (ADR-008, kein eigenes apps/mcp)
packages/canvas Eigene Canvas-Engine (framework-frei, kein React, kein DOM außer Canvas/Text-Overlay)
packages/db     Drizzle-Schema, Migrationen
packages/shared Typen, Zod-Schemas, limits.ts, Rollen
packages/ai     KI (nur Claude/Anthropic, eigener API-Schlüssel je Workspace)
packages/templates Startvorlagen (Draft-Baukasten, framework-frei)
packages/mermaid   Mermaid-Import (Parser, Ebenen-Layout → Formen)
deploy/         Compose-Datei für mittwald (mw stack deploy)
docs/           Konzept, Sprintplan, Deployment, Entscheidungen
```

## Befehle
- `pnpm dev` alles lokal · `pnpm build` · `pnpm test` · `pnpm lint` · `pnpm typecheck`
- `pnpm db:generate` / `pnpm db:migrate`
- `docker compose up` lokale Infrastruktur

## Harte Regeln
1. **Mandantentrennung:** Jede DB-Query mit `workspaceId`. Rechte immer serverseitig prüfen – auch im Sync-Server beim Connect.
2. **Validierung doppelt:** Zod im Client und Server. Limits nur aus `packages/shared/src/limits.ts`.
3. **Keine Hex-Werte in Komponenten** – nur Design-Tokens (CSS-Variablen / Tailwind-Theme).
4. **Canvas-Zugriff nur über `apps/web/src/canvas/`** (React-Anbindung an `packages/canvas`). Die Engine kennt weder React noch Next noch die API; Boards, Rechte und Sync kommen von außen. Entscheidung: `docs/adr/ADR-001-eigene-canvas-engine.md`.
5. **DSGVO:** Keine personenbezogenen Daten in Logs. KI nur nach Workspace-Opt-in. Reichweitenmessung nur cookielos über das eigene Matomo (`/stat`, ohne Browser-Speicher und Geräte-Merkmale) auf berechtigtem Interesse mit Widerspruch (Schalter `wyt_optout`, Do Not Track, GPC) – ADR-006. Alles andere (nicht notwendige Cookies oder Browser-Speicher, fremde Tracker, Pixel, eingebettete Dienste) nur mit Einwilligung. Neuer Eintrag im Browser → Tabelle in der Datenschutzerklärung und Allowlist in `e2e/speicher.spec.ts`.
6. **Secrets** nur per Env, nie im Code. `.env.example` aktuell halten.
7. **Keine neuen Dependencies ohne Begründung** im PR-Text (Bundle-Size).
8. **UI-Texte Deutsch (Vorgabe) und Englisch**, über `messages/de.json` und `messages/en.json` – nie hart im Code. Neue Schlüssel immer in beiden Dateien (Typ und Test prüfen das). Server: `getT()` aus `@/i18n/server`, Client: `useT()` aus `@/i18n/client`. Rechtstexte bleiben deutsch.
9. Neue Ideen → `docs/BACKLOG.md`, nicht in den laufenden Sprint.

## Workflow
- Vor jedem Sprint: Plan-Mode, Plan zeigen, auf Freigabe warten.
- Nach jeder Aufgabe: `pnpm lint && pnpm typecheck && pnpm test`.
- Am Sprintende: SPRINTPLAN.md abhaken, kurze Zusammenfassung in `docs/CHANGELOG.md`.
- Commits: Conventional Commits mit Sprint-Scope, z. B. `feat(s3): live cursors`.
