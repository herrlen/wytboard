# ADR-008: MCP-Server als Route der Web-App, Zugang per Workspace-Token oder OAuth

- **Status:** angenommen
- **Datum:** 2026-10-19
- **Entschieden von:** Len („MCP-Server wie bei inhouseticket, Sprint 9“)

## Kontext

Sprint 9 sah `apps/mcp` vor: einen eigenen Node-Container auf Port 3002 unter `mcp.wytboard.com`
(KONZEPT §4.3, SPRINTPLAN Sprint 9) mit den Werkzeugen `list_boards`, `get_board`,
`create_sticky`, `create_frame`, `add_mindmap`, `summarize_board`, `search_boards` und einem Token
je Workspace. inhouseticket betreibt seinen MCP-Server seit Wochen als Route der Web-App
(`/mcp`, offizielles SDK, API-Tokens und OAuth für den claude.ai-Connector).

## Entscheidung

- **Route statt eigenem Container:** `https://app.wytboard.com/mcp` im web-Container
  (`apps/web/src/app/(app)/app/mcp/route.ts`, Host-Routing wie jede App-Seite). Gründe: Better
  Auth (OAuth-Provider, Sitzungen, Anmeldung, Zustimmungsseite) lebt in der Web-App; Rechte,
  Datenbank-Abfragen und Canvas-Anbindung sind dort schon vorhanden; ein Container, eine Domain und
  ein Zertifikat weniger, kein zweiter Weg für Secrets. Last ist gering (Claude ruft ein Werkzeug,
  wartet, ruft das nächste). `mcp.wytboard.com` und `apps/mcp` entfallen; wird der Server später
  ausgelagert, bleibt die Adresse `app.wytboard.com/mcp` als Weiterleitung.
- **Offizielles SDK** `@modelcontextprotocol/sdk` 1.32.0 (wie inhouseticket), Transport
  „Streamable HTTP“ zustandslos mit JSON-Antworten (`WebStandardStreamableHTTPServerTransport`):
  je Anfrage ein Server, gebunden an Person und Workspace des Tokens. Kein SSE, keine Sitzungen.
  Neue Abhängigkeit nur serverseitig (kein Einfluss auf das Browser-Bundle).
- **Zugang 1 – Workspace-API-Token** (`wyt_` + 32 Zufallsbytes, base64url) für Claude Code, Claude
  Desktop mit Konfigurationsdatei und andere Programme. Tabelle `api_token`: Workspace, Person,
  Name, **nur SHA-256-Hash**, Ablauf (30/90/365 Tage oder ohne), zuletzt benutzt (höchstens
  minütlich), widerrufen. Anlegen und Widerrufen nur Owner/Admin unter Workspace → „Claude“; Admins
  sehen und widerrufen alle Tokens des Workspaces. Höchstens 20 aktive je Workspace. Das Token
  wird einmal angezeigt, zusammen mit dem fertigen Befehl `claude mcp add …`.
- **Zugang 2 – OAuth 2.1** für den claude.ai-Connector (und Claude Desktop über „Benutzerdefinierter
  Konnektor“): `@better-auth/oauth-provider` 1.7.7 (passend zu Better Auth 1.7.7) mit
  dynamischer Client-Registrierung, PKCE (S256), undurchsichtigen Tokens nur als Hash, Discovery
  nach RFC 8414/9728 unter `/.well-known/…` (App-Domain), `WWW-Authenticate` mit
  `resource_metadata` bei 401. **Audience:** Tokens gelten nur, wenn sie für genau
  `https://app.wytboard.com/mcp` ausgestellt wurden (`resource`, RFC 8707). **Zustimmungsseite**
  `/oauth/consent`: Workspace wählen, Host der Weiterleitung groß angezeigt, bekannte Hosts
  (claude.ai, claude.com über https) als „Adresse von Anthropic“, Loopback als „Programm auf diesem
  Gerät“, alles andere als **„Nicht verifizierte Anwendung“** mit Pflicht-Häkchen – der Name einer
  App ist bei offener Registrierung frei wählbar, die Weiterleitung nicht. App-Namen ohne Steuer-
  und Richtungszeichen, höchstens 60 Zeichen. Die Wahl steht in `oauth_workspace`; Trennen unter
  „Claude“ löscht Zustimmung, Tokens und Wahl. Die Anmeldung läuft wie immer (Passwort,
  Anmeldelink, Google, Registrierung); danach geht es zur OAuth-Anfrage zurück.
- **Rechte bei jedem Aufruf aus der Datenbank:** Ein Token handelt mit den aktuellen Rechten der
  Person (API-Token: wer es angelegt hat; OAuth: wer zugestimmt hat). Gesperrter Workspace
  (ADR-003), entfernte Mitgliedschaft, Widerruf, Ablauf → sofort 401. Board-Rollen wie in der App
  (`effectiveBoardRole`); Lesen für alle Rollen, Schreiben ab Bearbeiten, bei Workshop-Sperre nur
  der Board-Owner. Wird ein Admin herabgestuft, handeln seine Tokens mit der neuen Rolle weiter.
  Plan-Funktion `mcp` bis zum Billing für alle (wie PDF und Versionen, `limitsFor`).
- **Schreiben über den Sync-Server, nicht an ihm vorbei:** Die Web-App verbindet sich je Werkzeug
  mit einem frischen Sync-Ticket (Rolle der Person, 60 s, einmal nutzbar) als Yjs-Client
  (`apps/web/src/mcp/live-board.ts`, Node-WebSocket, gleiches Protokoll wie der Browser), holt den
  Stand, führt die Änderung im Y.Doc aus (`apps/web/src/canvas/mcp-board.ts` mit `Board` und dem
  Vorlagen-Baukasten `Draft` – die Engine selbst bleibt unverändert), schickt das Update und gleicht
  ab, ob der Server es übernommen hat. So gelten Rechteprüfung, Sperre, Größengrenzen (Update
  5 MB, Stand 20 MB, vorab geprüft) und Persistenz des Sync-Servers unverändert, und offene Editoren
  sehen neue Stickies sofort. Der Sync-Server ist dafür **nicht** geändert. Neue optionale Env
  `SYNC_INTERNAL_URL` (im Stack `ws://sync:3001`, sonst `NEXT_PUBLIC_SYNC_URL`).
- **Lesen:** `get_board`/`summarize_board` live über den Sync-Server (gleiches Verfahren ohne
  Änderung); ist er nicht erreichbar, der gespeicherte Stand (höchstens einige Sekunden alt,
  gekennzeichnet). `search_boards` durchsucht Titel und gespeicherte Inhalte der 200 zuletzt
  geänderten Boards des Workspaces.
- **`summarize_board` ruft keine KI auf:** Es liefert eine Gliederung (Frames mit Stickies und
  Texten, Kanban-Spalten mit Karten, Mindmaps als Bäume, freie Inhalte, Pfeile mit den Texten ihrer
  Enden); Claude fasst selbst zusammen. Damit fließen keine Daten über unseren Anthropic-Weg.
- **Grenzen** in `TECH_LIMITS` (`mcp*`): Anfrage 1 MB, 20 Nachrichten je Batch, 120 Nachrichten je
  Token und Minute, 300 je Workspace, 60 Schreibvorgänge je Workspace und Minute, 50 Stickies je
  Aufruf, Mindmap 100 Knoten und 4 Ebenen, Text wie im Editor (10 000 Zeichen), Ausgaben
  höchstens 60 000 Zeichen. Eingaben mit Zod (Schema des SDK), Mindmap-Ebenen als feste,
  strikte Objekte (übersichtliches JSON-Schema für Claude). OAuth-Registrierung 10 und
  Token-Endpunkt 30 je IP und Minute.
- **Protokoll ohne Inhalte:** je Werkzeug eine Zeile `[mcp] {"tool","workspace","token","board",
  "ok","ms"}` – Token als Datenbank-Kennung (`api:<id>`/`oauth:<id>`), nie Titel, Texte, Namen oder
  Adressen (Regel 5).
- **Header:** `/mcp` und `/.well-known/…` laufen durch den Proxy der App-Domain (CSP mit Nonce,
  `X-Robots-Tag: noindex, nofollow`) und bekommen die festen Sicherheits-Header aus
  `next.config.ts`. Die Discovery-Dokumente erlauben CORS (`*`), `/mcp` nicht (Claude ruft es
  serverseitig auf). Tokens nur im Authorization-Header, nie in der URL.

## Folgen

- Migration `0009_mcp` (rein additiv: `api_token`, OAuth-Tabellen, `oauth_workspace`). Neue
  optionale Env `SYNC_INTERNAL_URL`. Nur der web-Container wird neu gebaut; sync bleibt.
- KONZEPT, CLAUDE.md und DEPLOYMENT nennen `app.wytboard.com/mcp` statt `mcp.wytboard.com`.
- Datenschutzerklärung und AVV: Der MCP-Zugriff ist eine Weisung des Kunden; Claude/Anthropic ist
  der Dienst des Kunden, kein Unterauftragsverarbeiter von uns.
- Ein Code, der zweimal eingelöst wird, widerruft die damit ausgestellten Tokens (Better Auth,
  OAuth 2.1) – Claude holt sich dann neue.
- **Nachtrag 2026-10-19 – `create_board`:** Neues Board im Workspace der Verbindung über denselben
  Weg wie das Dashboard (`createBoard` mit Plan-Limit, Startvorlagen `kanban`/`retro` aus
  `packages/templates`), Titel nach `TECH_LIMITS.boardTitleMaxLength`. Rechte wie
  `createBoardAction`: ab Workspace-Rolle Mitglied, Gäste bekommen einen Werkzeug-Fehler. Die Rolle
  auf dem neuen Board ergibt sich wie in der App aus der Workspace-Rolle (kein eigener
  `board_member`-Eintrag). Zählt zum Schreib-Budget.
- Offen (Backlog): Werkzeuge zum Ändern und Löschen, Zähler im Admin-Bereich (Betreiber-Übersicht),
  Rate-Limits über Redis bei mehreren web-Instanzen, eigener Hinweis an Admins bei neuen
  OAuth-Verbindungen.
