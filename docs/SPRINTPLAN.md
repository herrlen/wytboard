# wytboard – Sprintplan

Sprintlänge: **1 Woche** · Ziel: öffentlicher Launch nach **Sprint 9** (durch die eigene Canvas-Engine ca. 4–6 Wochen später als ursprünglich, ADR-001) · Arbeitsweise: Claude Code in VS Code, Plan-Mode vor jedem Sprint, `/compact` zwischen Sprints.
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
- ☑ Drizzle-Schema: users, workspaces, members, folders, boards, board_members
- ☑ Better Auth: Magic Link + Google OAuth, Session-Cookie auf `.wytboard.com` (Google aktiv, sobald Zugangsdaten gesetzt sind)
- ☑ Onboarding: Workspace anlegen (Name), Einladung per E-Mail
- ☑ Dashboard: Boards-Liste (Grid/Liste), Neu, Umbenennen, Löschen (Papierkorb), Ordner, Favoriten, Suche
- ☑ Rollen-Middleware + Tests für Mandantentrennung
**Done:** Einloggen, Workspace, 3 Boards anlegen, zweiter User sieht sie nach Einladung.

## Sprint 2a – Canvas-Engine: Kern
- ☑ `packages/canvas`: Datenmodell (Shapes als Records, Yjs-kompatibel), Szenengraph, Kamera (Zoom/Pan, Pinch, Trackpad)
- ☑ Rendering mit Canvas2D: nur sichtbare Objekte (rbush), Raster, HiDPI, Neuzeichnen nur bei Änderung
- ☑ Formen: Rechteck, Ellipse, Linie; Auswahl (Klick, Rahmen, Shift), Verschieben, Skalieren, Drehen, Einrasten
- ☑ Undo/Redo, Kopieren/Einfügen, Löschen, Ebenen (vor/zurück)
- ☑ Board-Seite `/b/[id]` mit Toolbar, React-Anbindung in `apps/web/src/canvas/`
- ☑ Tests: Geometrie und Befehle (Vitest), Playwright für Zeichnen/Auswählen
- ☐ ⚠ **Messlatte:** 2.000 Objekte bei 60 fps beim Zoomen/Verschieben (Desktop, Mittelklasse) – sonst Entscheidung Plan B Excalidraw · headless gemessen: 60 fps Median, Render p95 < 10 ms; **Freigabe im echten Browser durch Len offen** (Anleitung in CHANGELOG.md)
**Done:** Formen zeichnen, auswählen, transformieren, Undo; Messlatte erreicht.

## Sprint 2b – Canvas-Engine: Inhalte & Persistenz
- ☑ Text (DOM-Overlay zum Bearbeiten, Umbruch, Autogröße), Sticky Notes (6 Farben, Autogröße)
- ☑ Pfeile/Konnektoren mit Andocken an Formen, wandern beim Verschieben mit
- ☑ Freihand/Marker (perfect-freehand), Radierer
- ☑ Frames (benannt, Inhalte wandern mit)
- ☑ Bilder: Upload, Paste, Drag & Drop → `/data/assets`, Größenlimit aus `limits.ts`
- ☑ Persistenz: Yjs-Stand laden/speichern über API (noch ohne Live-Sync)
- ☑ Thumbnail beim Verlassen, Tastenkürzel Miro-kompatibel (N, T, S, L, F), Topbar (Titel, Teilen, Präsenz-Platzhalter)
**Done:** Board mit Stickies, Text, Pfeilen, Freihand und Bild bearbeiten, neu laden, alles da; Thumbnail im Dashboard.

## Sprint 3 – Echtzeit-Multiplayer
- ☑ `apps/sync`: Yjs-Sync-Protokoll, ein Raum pro Board, Postgres-Persistenz (gedrosselt 5 s + beim Schließen)
- ☑ Client verbindet nach Abbruch automatisch neu (neues Ticket), keine verlorenen Änderungen
- ☑ Sync-Ticket-Endpoint (JWT 60 s, Rolle) und Prüfung beim Connect
- ☑ Live-Cursor, Namen, Farben, Präsenz-Avatare, Folgen-Modus (Yjs-Awareness)
- ☑ Teilen-Dialog: Rollen (Ansehen/Kommentieren/Bearbeiten), Share-Links, Gäste ohne Account
- ☑ Viewer readonly erzwungen (Server)
- ☑ Lasttest: 25 gleichzeitige Nutzer auf einem Board
**Done:** Zwei Browser bearbeiten gleichzeitig, Link-Gast sieht live mit.

## Sprint 4 – Miro-Werkzeuge & Vorlagen
- ☑ Sticky-Komfort: Tab = Nachbar-Sticky, Doppelklick-Erstellung, Autor-Anzeige
- ☑ Frames mit Namen + Frame-Liste in Sidebar
- ☑ Mindmap-Modus (Tab/Enter erzeugt Äste, Auto-Layout)
- ☑ Kanban-Objekt (Spalten + Karten)
- ☑ Vorlagen-System (`isTemplate`-Boards) + 20 Startvorlagen, Vorlagen-Picker beim Neu-Anlegen
- ☑ Mermaid-Import (Flowchart, Sequence) → Shapes
**Done:** Retro-Vorlage auswählen, ausfüllen, Mindmap und Flowchart erstellen.

## Sprint 5 – Workshops, Kommentare, Export
Auf Wunsch geteilt: 5a Workshop-Funktionen, 5b Kommentare, Export, Versionen.

### Sprint 5a – Workshop-Funktionen
- ☑ Sitzungskanal im Sync-Server (Nachrichtentyp 2): Rollen und Limits serverseitig geprüft
- ☑ Timer, Voting (Punkte je Teilnehmer), Reaktionen
- ☑ „Alle zu mir holen“, Board sperren
- ☑ Präsentationsmodus (Frames als Folien) + Frame-Reihenfolge per Ziehen
**Done 5a:** Moderator sperrt, holt alle zu sich, startet Timer und Voting; Ansehen-Gast stimmt ab und reagiert; Präsentation in eigener Reihenfolge.

### Sprint 5b – Kommentare, Export, Versionen
- ☑ Kommentare an Shapes/Positionen, @-Mentions, E-Mail-Benachrichtigung, Auflösen
- ☑ Export PNG/SVG, PDF (Frames = Seiten), JSON-Backup
- ☑ Versionen: stündliche Snapshots, Wiederherstellen
**Done:** Kompletter Workshop mit Timer, Voting und PDF-Export.

## Sprint 6 – KI (wytAI)
- ☑ `packages/ai`: Claude (Anthropic) mit eigenem Schlüssel je Workspace, Streaming (mittwald AI gestrichen, Entscheidung Len)
- ☑ KI-Panel: Prompt → Mindmap / Flowchart / Stickies / Kanban auf Canvas
- ☑ Auswahl clustern, zusammenfassen, Ideen ergänzen
- ☑ Verbrauch je Workspace (`ai_usage`), Opt-in je Workspace (DSGVO-Hinweis); Credits je Plan: Entscheidung in Sprint 8
**Done:** „Erstelle eine Kampagnen-Roadmap Q1“ erzeugt ein brauchbares Board.

## Sprint 7 – Marketing-Site wytboard.com
Auf Wunsch geteilt (13.10.2026): 7a Seiten und SEO-Technik (noch noindex), 7b Rechtstexte-Rest, Statistik und Livegang.

### Sprint 7a – Startseite, Vorlagen, SEO-Seiten
- ☑ Landingpage nach KONZEPT §5 mit lebenden Produktausschnitten (`docs/SPRINT7-STARTSEITE.md`): Hero mit animiertem Board, So funktioniert’s, Use-Case-Tabs, Funktionskacheln, Vertrauen, Vorlagen-Teaser, FAQ (Preise-Teaser erst mit Sprint 8)
- ☑ `/vorlagen`, `/vorlagen/[slug]`, `/online-whiteboard`, `/mindmap-online`, `/kanban-board-online`, `/flussdiagramm-online`, `/miro-alternative`
- ☑ Impressum und Datenschutz (vorgezogen – die App war ohne live)
- ☑ SEO: Metadaten, Sitemap, robots, strukturierte Daten, Schalter `SITE_INDEXABLE`
- ☑ Lighthouse: Desktop 100, mobil 94–97 (Performance), Accessibility 100

### Sprint 7b – Rechtliches, Statistik, Livegang
- ☑ AGB und AVV als Entwurf (`/agb`, `/avv`, Fußzeile, Login, Hinweis bei der Registrierung, Sitemap) – **offen: AGB, AVV und Datenschutz anwaltlich prüfen lassen**
- ☑ Analytics ohne Cookies: Matomo wie inhouseticket (`/stat`-Proxy), Website und App als ein Funnel (ADR-006); Datenschutz-Abschnitt als Entwurf
- ☑ OG-Bild (`/og.png`, Open Graph und Twitter-Karte auf allen Website-Seiten)
- ☐ `/preise` (nach Sprint 8 bzw. Preisentscheidung)
- ☑ `SITE_INDEXABLE=true` – live seit 2026-10-18 (robots/Sitemap je Host, App-Domain `X-Robots-Tag`, ADR-006)
**Done:** wytboard.com live, Vorlagen-Seiten indexierbar.

## Sprint 8 – Billing & Limits
- ☐ Stripe Checkout + Customer Portal, Webhooks
- ☐ Plan-Limits aus `limits.ts` (Boards, Versionen, KI-Credits, Gäste)
- ☐ Upgrade-Hinweise in der App (dezent)
- ☐ Rechnungen, USt (Stripe Tax), Testmodus durchspielen
**Done:** Free → Pro Upgrade end-to-end im Testmodus.

## Sprint 9 – MCP, Härtung, Launch
- ☑ MCP-Server: Tools `list_boards`, `get_board`, `create_sticky`, `create_frame`, `add_mindmap`, `summarize_board`, `search_boards`; Token pro Workspace – als Route `app.wytboard.com/mcp` statt `apps/mcp`, dazu OAuth für den claude.ai-Connector (ADR-008)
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
| Eigene Engine erreicht Miro-Qualität nicht rechtzeitig | Messlatte nach Sprint 2a (2.000 Objekte, 60 fps); Engine hinter `apps/web/src/canvas/` gekapselt, Plan B Excalidraw (MIT) |
| WebSocket-Limits mittwald | Spike Sprint 0; Fallback Sync unter `app.wytboard.com/sync` |
| Sync-Performance bei großen Boards | Lasttest Sprint 3, Snapshot-Drosselung, Asset-Lazy-Load |
| Scope-Creep (Miro ist riesig) | Neue Ideen nur ins Backlog, nie in laufenden Sprint |
