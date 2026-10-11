# wytboard – Prompts für Claude Code (VS Code)

## 0. Vorbereitung (Terminal)
```bash
mkdir wytboard && cd wytboard
git init -b main
git remote add origin git@github.com:herrlen/wytboard.git
mkdir docs
# CLAUDE.md ins Root, KONZEPT.md + SPRINTPLAN.md nach docs/ kopieren
git add . && git commit -m "chore(s0): konzept, sprintplan, claude.md"
git push -u origin main
code .
```
Dann Claude Code in VS Code öffnen, **Plan-Mode** aktivieren und Prompt 1 einfügen.

---

## Prompt 1 – Sprint 0: Fundament & Hosting
```
Lies CLAUDE.md, docs/KONZEPT.md und docs/SPRINTPLAN.md vollständig.

Setze Sprint 0 um. Zeige mir zuerst den Plan (Ordnerstruktur, Pakete mit Versionen, Dateien), warte auf Freigabe, dann implementiere Schritt für Schritt.

Anforderungen:
1. Monorepo mit pnpm Workspaces + Turborepo:
   - apps/web: Next.js (aktuelle stabile Version, App Router, TypeScript strict, Tailwind). Middleware routet nach Host: wytboard.com → Marketing (app/(marketing)), app.wytboard.com → App (app/(app)). Lokal: localhost:3000 = Marketing, app.localhost:3000 = App.
   - apps/sync: Node.js 24 + TypeScript, HTTP-Server mit GET /health und WebSocket-Endpoint /echo (nur für den Hosting-Spike).
   - packages/shared (Typen, Zod, limits.ts mit Plan-Limits aus KONZEPT §3), packages/db (Drizzle, noch leeres Schema + Migrationssetup).
2. Tooling: ESLint, Prettier, Vitest, Playwright-Grundgerüst, Skripte dev/build/test/lint/typecheck im Root.
3. Design-Tokens: CSS-Variablen in apps/web/src/styles/tokens.css + Tailwind-Theme-Mapping (brand, surface, text, 6 Sticky-Farben). Keine Hex-Werte in Komponenten.
4. docker-compose.yml lokal: web, sync, postgres:16, redis:7 mit Volumes.
5. Dockerfiles (multi-stage, node:24-alpine, non-root user) für web und sync, Healthchecks.
6. GitHub Actions: lint, typecheck, test, Docker-Build, Push nach ghcr.io/herrlen/wytboard-web und -sync bei Push auf main.
7. .env.example mit allen Variablen (DATABASE_URL, REDIS_URL, AUTH_SECRET, NEXT_PUBLIC_SYNC_URL, APP_URL, MARKETING_URL).
8. docs/DEPLOYMENT.md: Schritt-für-Schritt für mittwald mStudio (Server mit Container-Hosting):
   - Container web (Port 3000), sync (Port 3001), db (postgres:16) mit Volumes
   - Image-Pull aus GHCR (Registry-Zugang)
   - Domains: wytboard.com + app.wytboard.com → web, sync.wytboard.com → sync, SSL
   - wytboard.de, www.wytboard.de, www.wytboard.com → 301 auf https://wytboard.com
   - Alternative Befehle per mittwald CLI (mw), soweit möglich
   - Test für den WebSocket-Spike: wss://sync.wytboard.com/echo
9. Marketing-Startseite als Platzhalter („wytboard – bald verfügbar“) und App-Seite mit Login-Platzhalter.

Akzeptanz: pnpm install && pnpm build && pnpm test laufen grün; docker compose up startet alles; /health antwortet in web und sync.
Commits in sinnvollen Schritten, Conventional Commits mit Scope s0.
Hake am Ende Sprint 0 in docs/SPRINTPLAN.md ab (außer mittwald-Schritten, die ich manuell mache).
```

---

## Prompt-Vorlage – Sprint 1 bis 9
```
Lies CLAUDE.md und den Abschnitt „Sprint <N>“ in docs/SPRINTPLAN.md sowie die relevanten Teile von docs/KONZEPT.md.

Setze Sprint <N> um. Plan-Mode: zeige Plan (Dateien, Schema-Änderungen, neue Dependencies mit Begründung, Tests), warte auf Freigabe.

Pflicht:
- Mandantentrennung und Rechteprüfung (auch in apps/sync)
- Zod-Validierung Client + Server, Limits nur aus packages/shared/src/limits.ts
- Canvas nur über apps/web/src/canvas/ (Engine in packages/canvas, framework-frei)
- UI-Texte in messages/de.json
- Tests für jede neue Server-Logik, Playwright-Test für den Hauptflow des Sprints
- Nach jeder Teilaufgabe: pnpm lint && pnpm typecheck && pnpm test

Am Ende: Checkboxen in SPRINTPLAN.md abhaken, Eintrag in docs/CHANGELOG.md, Liste offener Punkte für den nächsten Sprint.
Commits: Conventional Commits mit Scope s<N>.
```

---

## Prompt – Sprint 7: Marketing-Site (Ergänzung zur Vorlage)
```
Zusätzlich zur Sprint-Vorlage: Baue die Landingpage für wytboard.com nach docs/KONZEPT.md §5.
Orientiere dich an der Struktur von miro.com/de (Navigation, Hero mit animiertem Board, Use-Case-Tabs, Plattform-Kacheln, Vorlagen-Galerie, Preise-Teaser, Ressourcen, Footer), aber übernimm keine Texte, Bilder oder Markenelemente.
Hero-Animation: echtes Mini-Board als React-Komponente (Stickies erscheinen, zwei fremde Cursor bewegen sich, KI-Prompt erzeugt eine Mindmap) – kein Video, Ladezeit beachten.
Alle Texte deutsch, Fokus-Keywords: Online Whiteboard, Miro Alternative, Whiteboard DSGVO, Retro Vorlage, Mindmap online.
Lighthouse Performance und SEO ≥ 95 auf Mobile.
```

---

## Review-Prompts
**Sprint-Review**
```
Prüfe den aktuellen Sprint gegen docs/SPRINTPLAN.md und CLAUDE.md: Was fehlt, was verletzt Regeln (Mandantentrennung, Rechte im Sync, Hex-Werte, Limits, DSGVO-Logs)? Liste nach Schwere, schlage Fixes vor, ändere noch nichts.
```

**Security-Check**
```
Führe einen Security-Review durch: Auth, Session-Cookies, Share-Links, Sync-Token, Upload-Endpoint (Typ/Größe/Pfad), Rate-Limits, CSP/Header, Abhängigkeiten (pnpm audit). Ergebnis als Tabelle mit Risiko und Fix.
```

**Performance-Check Canvas**
```
Erzeuge ein Testboard mit 2.000 Shapes und 30 simulierten Nutzern. Miss FPS, Sync-Latenz und Snapshot-Größe. Schlage Optimierungen vor.
```

---

## Zwischen den Sprints
- `/compact`
- `git push` → GitHub Actions baut Images → in mittwald Container neu starten (oder Auto-Pull)
- Kurz manuell auf app.wytboard.com testen, dann nächsten Sprint starten
