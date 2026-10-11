# wytboard – Sprintplan

Sprintlänge: **1 Woche** · Ziel: öffentlicher Launch nach **Sprint 9** · Arbeitsweise: Claude Code in VS Code, Plan-Mode vor jedem Sprint, `/compact` zwischen Sprints.
Commit-Konvention: `feat(s3): …`, `fix(s3): …`, `chore(s0): …`

Legende: ☐ offen · ☑ erledigt · ⚠ Risiko

---

## Sprint 0 – Fundament & Hosting
**Ziel:** Leeres Monorepo läuft lokal und auf mittwald unter allen Domains.
- ☑ Monorepo: pnpm + Turborepo, `apps/web`, `apps/sync`, `packages/shared`, `packages/db`
- ☑ TypeScript strict, ESLint, Prettier, Vitest, Playwright-Grundgerüst
- ☑ `docker-compose.yml` lokal (web, sync, postgres, redis)
- ☑ Dockerfiles (multi-stage) für web & sync, Healthchecks `/health`
- ☑ GitHub Actions: Lint, Typecheck, Test, Docker-Build, Push nach GHCR
- ☑ mittwald: Container web/sync/db anlegen, Volumes, Env-Variablen
- ☑ Domains: wytboard.com, app., sync. inkl. SSL; **wytboard.de + www → 301 wytboard.com**
- ☑ ⚠ **Spike:** WebSocket-Echo über `sync.wytboard.com` testen (Upgrade-Header, Timeouts) – geht; gelegentliche Abbrüche durch den Ingress, Client muss neu verbinden (DEPLOYMENT.md §5)
- ☑ `docs/` angelegt: KONZEPT.md, SPRINTPLAN.md, DEPLOYMENT.md
**Done:** `https://app.wytboard.com/health` und `wss://sync.wytboard.com/health` antworten.

## Sprint 1 – Auth, Workspaces, Dashboard
- ☐ Drizzle-Schema: users, workspaces, members, folders, boards, board_members
- ☐ Better Auth: Magic Link + Google OAuth, Session-Cookie auf `.wytboard.com`
- ☐ Onboarding: Workspace anlegen (Name), Einladung per E-Mail
- ☐ Dashboard: Boards-Liste (Grid/Liste), Neu, Umbenennen, Löschen (Papierkorb), Ordner, Favoriten, Suche
- ☐ Rollen-Middleware + Tests für Mandantentrennung
**Done:** Einloggen, Workspace, 3 Boards anlegen, zweiter User sieht sie nach Einladung.

## Sprint 2 – Canvas (Single-User)
- ☐ tldraw einbinden (License-Key per Env), deutsche UI-Übersetzung
- ☐ Board-Seite `/b/[id]`, Topbar (Titel, Teilen, Präsenz-Platzhalter), Zurück zum Dashboard
- ☐ Persistenz: Snapshot laden/speichern über API (noch ohne Sync)
- ☐ Asset-Upload (Bilder, Paste, Drag & Drop) → `/data/assets`, Größenlimit
- ☐ Thumbnail-Erzeugung beim Verlassen
- ☐ Tastenkürzel Miro-kompatibel (N, T, S, L, F)
**Done:** Board bearbeiten, neu laden, alles da; Thumbnail im Dashboard.

## Sprint 3 – Echtzeit-Multiplayer
- ☐ `apps/sync`: TLSocketRoom pro Board, Postgres-Persistenz (gedrosselt 5 s + onClose)
- ☐ Sync-Ticket-Endpoint (JWT 60 s, Rolle) und Prüfung beim Connect
- ☐ Live-Cursor, Namen, Farben, Präsenz-Avatare, Folgen-Modus
- ☐ Teilen-Dialog: Rollen (Ansehen/Kommentieren/Bearbeiten), Share-Links, Gäste ohne Account
- ☐ Viewer readonly erzwungen (Server)
- ☐ Lasttest: 25 gleichzeitige Nutzer auf einem Board
**Done:** Zwei Browser bearbeiten gleichzeitig, Link-Gast sieht live mit.

## Sprint 4 – Miro-Werkzeuge & Vorlagen
- ☐ Eigene Sticky-Shape (6 Farben, Autogröße, Tab = Nachbar-Sticky, Autor-Anzeige)
- ☐ Frames mit Namen + Frame-Liste in Sidebar
- ☐ Mindmap-Modus (Tab/Enter erzeugt Äste, Auto-Layout)
- ☐ Kanban-Objekt (Spalten + Karten)
- ☐ Vorlagen-System (`isTemplate`-Boards) + 20 Startvorlagen, Vorlagen-Picker beim Neu-Anlegen
- ☐ Mermaid-Import (Flowchart, Sequence) → Shapes
**Done:** Retro-Vorlage auswählen, ausfüllen, Mindmap und Flowchart erstellen.

## Sprint 5 – Workshops, Kommentare, Export
- ☐ Kommentare an Shapes/Positionen, @-Mentions, E-Mail-Benachrichtigung, Auflösen
- ☐ Timer, Voting (Punkte je Teilnehmer), Reaktionen
- ☐ „Alle zu mir holen“, Board sperren
- ☐ Präsentationsmodus (Frames als Folien)
- ☐ Export PNG/SVG, PDF (Frames = Seiten), JSON-Backup
- ☐ Versionen: stündliche Snapshots, Wiederherstellen
**Done:** Kompletter Workshop mit Timer, Voting und PDF-Export.

## Sprint 6 – KI (wytAI)
- ☐ `packages/ai`: Provider-Interface (Anthropic, mittwald AI), Streaming
- ☐ KI-Panel: Prompt → Mindmap / Flowchart / Stickies / Kanban auf Canvas
- ☐ Auswahl clustern, zusammenfassen, Ideen ergänzen
- ☐ Credits je Plan (`ai_usage`), Opt-in je Workspace (DSGVO-Hinweis)
**Done:** „Erstelle eine Kampagnen-Roadmap Q1“ erzeugt ein brauchbares Board.

## Sprint 7 – Marketing-Site wytboard.com
- ☐ Landingpage nach Struktur in KONZEPT §5 (Hero mit animiertem Board, Use-Case-Tabs, Kacheln, Vorlagen, Preise-Teaser)
- ☐ `/preise`, `/vorlagen`, `/vorlagen/[slug]`, `/online-whiteboard`, `/miro-alternative`
- ☐ Impressum, Datenschutz, AGB, AVV
- ☐ SEO: Metadaten, OG-Images, Sitemap, robots, strukturierte Daten
- ☐ Analytics ohne Cookies (Plausible/Matomo self-hosted)
- ☐ Lighthouse ≥ 95 (Performance, SEO)
**Done:** wytboard.com live, Vorlagen-Seiten indexierbar.

## Sprint 8 – Billing & Limits
- ☐ Stripe Checkout + Customer Portal, Webhooks
- ☐ Plan-Limits aus `limits.ts` (Boards, Versionen, KI-Credits, Gäste)
- ☐ Upgrade-Hinweise in der App (dezent)
- ☐ Rechnungen, USt (Stripe Tax), Testmodus durchspielen
**Done:** Free → Pro Upgrade end-to-end im Testmodus.

## Sprint 9 – MCP, Härtung, Launch
- ☐ `apps/mcp`: Tools `list_boards`, `get_board`, `create_sticky`, `create_frame`, `add_mindmap`, `summarize_board`, `search_boards`; Token pro Workspace
- ☐ Security: Rate-Limits, CSP, Header, Abhängigkeits-Scan, Pen-Test-Checkliste
- ☐ Backups (pg_dump-Cron + mittwald Backup), Restore-Test
- ☐ Monitoring: Uptime, Fehler-Logging (Sentry EU/GlitchTip), Sync-Metriken
- ☐ Launch: Produkt-Hunt-/LinkedIn-Plan, Onboarding-Mails
**Done:** Öffentlicher Launch.

---

## Backlog (nach Launch)
- Englische Version (`/en`), weitere Sprachen
- Tabellen, Dokumente auf dem Canvas, Talktrack (Video-Erklärungen)
- Integrationen: Slack, Google Drive, Jira, inhouseticket.com
- Öffentliche REST-API + Webhooks
- SSO (SAML/OIDC), Audit-Log-UI
- PWA/Offline, Tablet-Stift-Optimierung
- Vorlagen-Community

## Risiken
| Risiko | Gegenmaßnahme |
|---|---|
| tldraw-Lizenzkosten zu hoch | Früh Angebot einholen (Sprint 0); Canvas hinter Adapter kapseln, Fallback Excalidraw |
| WebSocket-Limits mittwald | Spike Sprint 0; Fallback Sync unter `app.wytboard.com/sync` |
| Sync-Performance bei großen Boards | Lasttest Sprint 3, Snapshot-Drosselung, Asset-Lazy-Load |
| Scope-Creep (Miro ist riesig) | Neue Ideen nur ins Backlog, nie in laufenden Sprint |
