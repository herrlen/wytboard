# wytboard – Produktkonzept

> Kollaboratives Online-Whiteboard in Miro-Qualität. Gehostet in Deutschland (mittwald), DSGVO-konform, schnell, klar.
> Domain: **wytboard.com** (wytboard.de → 301 auf .com) · Repo: `github.com/herrlen/wytboard`

---

## 1. Positionierung

| | Miro | **wytboard** |
|---|---|---|
| Hosting | USA/EU, US-Konzern | **Deutschland (mittwald), deutsche Firma** |
| Fokus | Enterprise-Plattform, sehr breit | **Teams & KMU, die schnell visuell arbeiten wollen** |
| Einstieg | viele Menüs, viele Formate | **in 10 Sekunden auf dem Board, Vorlagen sofort** |
| KI | Miro AI / Flows | **KI direkt auf dem Canvas, optional EU-gehostet** |
| Preis | ab ca. 8–16 $/User | **günstiger, transparent, Free-Plan mit echtem Nutzen** |

**Claim (Vorschlag):** „Das Whiteboard für Teams, die lieber machen als meeten. Made & hosted in Germany.“

**Zielgruppen:** Marketing-Teams, Agenturen, Produkt-/UX-Teams, Berater & Workshop-Moderatoren, Startups, Bildung.

---

## 2. Feature-Umfang (orientiert an miro.com/de)

### 2.1 Canvas (Kern, MVP)
- Unendliches Canvas, Zoom/Pan, Minimap, Raster an/aus
- Sticky Notes (6 Farben, Autogröße, Schnell-Erstellung per Doppelklick / Tab = Nachbar-Sticky)
- Formen, Text, Freihand, Marker, Radierer
- Konnektoren/Pfeile mit Andocken an Formen
- Frames (benannt, als Folien nutzbar)
- Bilder/Dateien (Drag & Drop, Paste)
- Gruppieren, Ausrichten, Sperren, Ebenen, Undo/Redo, Copy/Paste zwischen Boards
- Tastenkürzel wie Miro (N = Sticky, T = Text, S = Form, L = Linie, F = Frame)

### 2.2 Zusammenarbeit
- Echtzeit-Multiplayer mit Live-Cursorn, Namen, Farben
- Präsenz-Avatare oben rechts, „Folgen“-Modus (Bildschirm eines Nutzers folgen)
- Kommentare an Objekten/Positionen mit @-Erwähnung
- Teilen per Link: Ansehen / Kommentieren / Bearbeiten, optional Passwort & Ablaufdatum
- Gast-Zugang ohne Account (nur per Link)

### 2.3 Formate (Miro „Formate“)
- **Vorlagen** (Start: 20): Brainstorming, Retro, Kanban, User Journey, Customer Journey Map, Mindmap, Flowchart, SWOT, Lean Canvas, Business Model Canvas, Roadmap/Zeitachse, Org-Chart, Wireframe-Kit, Empathy Map, Eisenhower, Moodboard, Workshop-Agenda, OKR, Persona, Kampagnenplan
- **Mindmap-Modus** (Tab/Enter erzeugt Äste)
- **Diagramme** inkl. **Mermaid-Import**
- **Kanban** als Objekt auf dem Board
- **Tabellen** (einfach, später)
- **Präsentationsmodus** über Frames

### 2.4 Workshop-Werkzeuge
- Timer (für alle sichtbar), Voting (Punkte pro Teilnehmer), Reaktionen/Emojis
- „Alle zu mir holen“, Board sperren für Moderation
- Private Modus für Sticky-Sammlung (später)

### 2.5 KI („wytAI“)
- Prompt → Mindmap / Flowchart / Kanban / Sticky-Sammlung auf dem Canvas
- Ausgewählte Stickies clustern & benennen
- Auswahl zusammenfassen → Text/Dokument-Sticky
- Brainstorm-Ideen ergänzen
- Nur Claude (Anthropic) – jeder Workspace hinterlegt seinen **eigenen Anthropic-API-Schlüssel** (Entscheidung Len, 13.10.2026); die KI-Kosten laufen über dessen Anthropic-Konto
- Verbrauch wird je Workspace gezählt und angezeigt

### 2.6 Plattform
- **MCP-Server** (wie Miro): Claude kann Boards lesen, Stickies/Frames erzeugen, Inhalte zusammenfassen
- REST-API (später), Webhooks (später)
- Export: PNG, SVG, PDF (Frames als Seiten), JSON-Backup
- Board-Versionen (Snapshots, Wiederherstellen)

### 2.7 Organisation
- Workspaces mit Mitgliedern & Rollen (Owner, Admin, Member, Guest)
- Projekte/Ordner, Favoriten, Zuletzt geöffnet, Suche
- Board-Thumbnails im Dashboard

---

## 3. Pläne (Vorschlag, zu validieren)

| Plan | Preis | Inhalt |
|---|---|---|
| **Free** | 0 € | 3 bearbeitbare Boards, unbegrenzte Viewer, Share-Links mit Gästen, alle Vorlagen, 10 KI-Credits/Monat |
| **Pro** | 7 €/User/Monat (jährlich) | Unbegrenzte Boards, Export PDF, Versionen 30 Tage, 200 KI-Credits |
| **Team** | 12 €/User/Monat | Workspaces, Admin-Rollen, Passwort- und Ablauf-Links, Versionen 1 Jahr, 500 KI-Credits, MCP |
| **Business** | auf Anfrage | SSO, AV-Vertrag, Audit-Log |

Share-Links mit allen Rollen (Ansehen, Kommentieren, Bearbeiten) und Gäste ohne Account gibt es in
allen Plänen (Entscheidung Sprint 3). Alle Startvorlagen sind in allen Plänen frei – sie sind
Einstieg und Marketing zugleich (Entscheidung Sprint 4).

Billing via Stripe. Plan-Limits zentral in `packages/shared/src/limits.ts`.

---

## 4. Technische Architektur

### 4.1 Stack
- **Monorepo:** pnpm Workspaces + Turborepo
- **apps/web:** Next.js (App Router), TypeScript strict, Tailwind CSS – Marketing-Site + App (Host-basiertes Routing)
- **Canvas:** eigene Engine `packages/canvas` (Canvas2D, Szenengraph, räumlicher Index mit rbush, Freihand mit perfect-freehand, Text als DOM-Overlay) – keine Lizenzkosten, keine Anbieter-Abhängigkeit (ADR-001)
- **Multiplayer:** Yjs (CRDT), ein Y.Doc pro Board; Präsenz/Cursor über Yjs-Awareness
- **apps/sync:** Node.js 24, WebSocket mit Yjs-Sync-Protokoll (`y-protocols`), ein Raum pro Board
- **DB:** PostgreSQL 16 (Container) + Drizzle ORM
- **Cache/Presence/Rate-Limit:** Redis (mittwald)
- **Auth:** Better Auth – E-Mail + Passwort (Pflicht für jedes Konto, seit 2026-10-16), Magic Link und Google OAuth als Alternativen
- **Assets:** Volume `/data/assets` (später S3-kompatibel)
- **Validierung:** Zod (Client + Server)
- **KI:** `packages/ai` (Claude über das Anthropic-SDK, Schlüssel je Workspace verschlüsselt in der DB)
- **MCP:** Route `app.wytboard.com/mcp` im web-Container (Streamable HTTP, offizielles SDK, OAuth für claude.ai oder API-Token pro Workspace; Schreiben über den Sync-Server) – ADR-008, statt des ursprünglich geplanten `apps/mcp`
- **Tests:** Vitest + Playwright
- **Deployment:** Docker-Container auf mittwald Server (Container-Hosting)

### 4.2 Domains & Routing
| Host | Ziel |
|---|---|
| `wytboard.com` | Marketing-Site (Next.js, statisch/ISR) |
| `app.wytboard.com` | App (Dashboard, Boards) – gleicher Next-Container |
| `sync.wytboard.com` | WebSocket-Sync-Container |
| `app.wytboard.com/mcp` | MCP-Server (seit Sprint 9, ADR-008; `mcp.wytboard.com` entfällt) |
| `wytboard.de`, `www.*` | 301 → `https://wytboard.com` (mittwald Domain-Weiterleitung) |

### 4.3 Container auf mittwald
```
web    (Next.js, Port 3000)   ← wytboard.com, app.wytboard.com
sync   (Node WS, Port 3001)   ← sync.wytboard.com
(MCP läuft im web-Container unter app.wytboard.com/mcp, ADR-008 – kein eigener Container)
db     (postgres:16, Volume /var/lib/postgresql/data)
redis  (mittwald Redis oder redis:7 Container)
```
Volume `/data/assets` geteilt zwischen web & sync. Tägliche DB-Backups (mittwald Backup + `pg_dump`-Cronjob).

### 4.4 Datenmodell (Kern)
- `users` (id, email, name, avatar, locale)
- `workspaces` (id, name, slug, plan, stripeCustomerId)
- `workspace_members` (workspaceId, userId, role)
- `folders` (id, workspaceId, name, parentId)
- `boards` (id, workspaceId, folderId, title, thumbnailUrl, createdBy, isTemplate, updatedAt)
- `board_members` (boardId, userId, role: owner|editor|commenter|viewer)
- `share_links` (id, boardId, token, role, passwordHash?, expiresAt?, revokedAt?)
- `board_snapshots` (boardId, version, state BYTEA = Yjs-Update, createdAt) – aktueller Stand + Versionen
- `assets` (id, boardId, path, mime, size, uploadedBy)
- `comments` (id, boardId, shapeId?, x, y, body, authorId, resolvedAt)
- `ai_usage` (workspaceId, month, credits)
- `api_token` (workspaceId, userId, name, tokenHash, expiresAt, revokedAt) – für MCP/API; OAuth-Tabellen und `oauth_workspace` für den claude.ai-Connector (ADR-008)
- `audit_log` (workspaceId, actorId, action, meta)

**Regel:** Jede Query ist workspace-gescoped. Rechteprüfung auch im Sync-Server beim Connect (Session oder Share-Token, Viewer = readonly).

### 4.5 Sync-Flow
1. Client öffnet Board → `GET /api/boards/:id/ticket` liefert kurzlebiges Sync-Token (JWT, 60 s, Rolle)
   – bei Verbindungsabbruch holt der Client ein neues Ticket und verbindet automatisch neu (mittwald-Ingress trennt gelegentlich, siehe DEPLOYMENT.md §5)
2. Client verbindet `wss://sync.wytboard.com/boards/:id?token=…`
3. Sync-Server prüft Token, lädt den Yjs-Stand aus Postgres (oder hält den Raum im RAM); Viewer bekommen keine Schreibrechte – ihre Updates werden serverseitig verworfen
4. Persistenz: Snapshot gedrosselt alle 5 s + beim Schließen des Raums; stündlich Version
5. Thumbnail-Erzeugung beim Schließen (serverseitig oder Client-Upload)

---

## 5. Marketing-Site wytboard.com (Struktur nach miro.com/de)

1. **Navigation:** Produkt · Einsatzbereiche · Vorlagen · Preise · Anmelden · „Kostenlos starten“
2. **Hero:** Claim + Unterzeile + CTA „Kostenlos starten“ + animiertes Board-Mockup (Stickies, Cursor anderer Nutzer, KI-Prompt)
3. **Use-Case-Tabs:** Brainstorming · Roadmap & Planung · Diagramme · Workshops – je Bild + 3 Bullets + Link
4. **Zahlen/Vertrauen:** Hosting in Deutschland · DSGVO · AV-Vertrag · Ladezeit
5. **Plattform-Kacheln:** KI auf dem Canvas · Unendlicher Canvas · Formate · Vorlagen · Sicherheit · MCP & Integrationen
6. **Vorlagen-Galerie** (Teaser, Link auf `/vorlagen`)
7. **Preise-Teaser** → `/preise`
8. **Ressourcen:** Vorlagen, Blog, Hilfe
9. **Footer:** Produkt, Einsatzbereiche, Tools, Rechtliches (Impressum, Datenschutz, AGB, AVV), Sprache

**SEO-Seiten:** `/vorlagen/[slug]` (je Vorlage eigene Seite, „Retro Vorlage kostenlos“ etc.), `/online-whiteboard`, `/mindmap-online`, `/kanban-board-online`, `/flussdiagramm-online`, `/miro-alternative`. Sprache: zuerst Deutsch, Englisch ab Phase 2 (`/en`).

---

## 6. Design

- **Leitbild:** „Weißes Papier, klare Stifte“ – viel Weißraum, ruhige UI, Farbe kommt aus den Inhalten
- Primärfarbe: kräftiges Blau oder Violett (Token `--color-brand`), Sticky-Palette 6 Farben
- Schrift: Inter oder Geist; UI-Ecken 10 px; Schatten dezent
- Alle Farben als Design-Tokens (CSS-Variablen + Tailwind), **keine Hex-Werte in Komponenten**
- Dark Mode für App-UI (Canvas bleibt hell wählbar)

---

## 7. Recht & DSGVO

- Impressum, Datenschutz, AGB, **AV-Vertrag** (Download im Team-Plan)
- Hosting & Datenhaltung ausschließlich mittwald (Deutschland)
- KI: Anthropic nur mit Hinweis/Opt-in je Workspace und eigenem Schlüssel des Workspaces
- Kein Tracking ohne Consent (Plausible/Matomo self-hosted auf mittwald)
- Löschkonzept: Board-Papierkorb 30 Tage, Account-Löschung vollständig

---

## 8. Risiken & offene Entscheidungen

| Thema | Status |
|---|---|
| Canvas-Grundlage | **entschieden 2026-10-11:** eigene Engine statt tldraw (Lizenz nur kommerziell gegen Gebühr). Plan B Excalidraw (MIT), falls die Engine nach Sprint 2a die Performance-Messlatte verfehlt – ADR-001 |
| WebSocket über mittwald-Container-Ingress | **Spike in Sprint 0** |
| Name der Pläne / Preise | Vorschlag, validieren |
| KI-Anbieter | entschieden: nur Claude, eigener Anthropic-Schlüssel je Workspace (13.10.2026) |
| KI-Credits je Plan (Tabelle §3) | offen: mit eigenem Schlüssel eigentlich hinfällig – in Sprint 8 entscheiden |
| Englische Version | Phase 2 |
| Mobile Apps | nicht im MVP (PWA reicht) |
