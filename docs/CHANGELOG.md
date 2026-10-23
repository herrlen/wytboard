# Changelog

## Papierkorb leert sich nach 30 Tagen (2026-10-23)

Auftrag Len. Löst den Backlog-Punkt „Wartungsjob in der App“ für den Papierkorb ein.

- **Intervall im web-Prozess** (`src/instrumentation.ts` → `src/lib/trash-purge.ts`): ein Lauf eine Minute nach dem Start, danach alle sechs Stunden. Gelöscht wird, was länger als `TECH_LIMITS.trashRetentionDays` = 30 Tage im Papierkorb liegt (wie in AGB, AVV und KONZEPT §7), danach die Dateien jedes Boards (`removeBoardAssets`, wie beim endgültigen Löschen von Hand)
- **Warum web und kein Cronjob:** keine neue Infrastruktur, kein Endpunkt mit neuem Secret, kein mittwald-Cronjob; web verwaltet als einziger Prozess die Dateien im Volume `assets`
- **Mehrfach gleichzeitig harmlos:** `purgeTrash` löscht unter einer transaktionalen Postgres-Advisory-Sperre (`pg_try_advisory_xact_lock`), ein zweiter Lauf überspringt; im selben Prozess überlappen Läufe nicht. Vorlagen nie. Protokoll nur mit Anzahlen
- `purgeTrash` liefert jetzt die gelöschten Boards (`workspaceId`, `boardId`) statt einer Zahl
- Tests: Unit (30-Tage-Stichtag, Dateien je Board, Fehler bei Dateien, Zeitplan, keine Überlappung), DB (Grenze 29/30/31 Tage, aktive Boards und Vorlagen bleiben, zweiter Lauf, gehaltene Sperre)

Neue Abhängigkeiten: keine. Keine Migration, keine neue Variable.

## MCP-Werkzeug `create_board` (2026-10-19)

Auftrag Len. Ergänzt ADR-008 (Nachtrag).

- **`create_board`**: legt im Workspace der Verbindung ein Board an – `title` (Pflicht), `template` `blank` (Vorgabe) | `kanban` | `retro`; liefert `board_id`, `title`, `url` (`APP_URL/b/<id>`) und `role`
- **Gleicher Weg wie „Neues Board“ im Dashboard:** `createBoard` aus `@wytboard/db` mit dem Board-Limit des Plans (Transaktion mit Sperre), Startvorlagen `kanban` und `retro` aus `packages/templates` (gleiche Kennungen wie im Dialog), angelegt von der Person des Tokens. Titel wie in der App höchstens `TECH_LIMITS.boardTitleMaxLength` = 120 Zeichen (Auftrag nannte 200 – die strengere App-Grenze gilt)
- **Rechte:** ab Workspace-Rolle Mitglied wie im Dashboard; Gäste bekommen einen Werkzeug-Fehler (`isError`), ebenso volles Board-Limit, leerer Titel und das Schreib-Budget. Gesperrter Workspace → wie bisher 401. Rolle auf dem neuen Board wie in der App: Owner/Admin des Workspaces → `owner`, Mitglied → `editor` als Ersteller (darf es wie im Dashboard verschieben und löschen)
- Bestehende Werkzeuge unverändert; Hilfe unter „Claude“ (DE/EN), DEPLOYMENT §11
- Tests: Unit (Anlage mit Vorlagen, Titel leer/zu lang, Gast, Plan-Limit, Budget, Fehler als `isError` über das MCP-Protokoll), E2E (`mcp.spec.ts`: Kanban-Board über HTTP, Link öffnet den Editor mit Inhalt, leerer Titel)

Neue Abhängigkeiten: keine.

## MCP-Server für Claude (2026-10-19, Sprint 9)

Auftrag Len. Entscheidung: `docs/adr/ADR-008-mcp-server.md`.

- **`https://app.wytboard.com/mcp`** als Route der Web-App statt eines eigenen `apps/mcp`-Containers (SPRINTPLAN sah `apps/mcp` und `mcp.wytboard.com` vor), offizielles SDK `@modelcontextprotocol/sdk`, Streamable HTTP zustandslos
- **Werkzeuge:** `list_boards`, `get_board`, `search_boards` (Titel und Inhalte, nur im Workspace des Tokens), `summarize_board` (Gliederung ohne KI – Frames, Kanban, Mindmaps, freie Inhalte, Pfeile; Claude fasst selbst zusammen), `create_sticky` (auch in einen Frame, der mitwächst), `create_frame`, `add_mindmap` (echte Mindmap-Knoten mit Auto-Layout)
- **Schreiben über den Sync-Server:** frisches Ticket mit der Rolle der Person, Yjs-Update wie aus dem Browser, Abgleich, ob der Server es übernommen hat – Rechte, Workshop-Sperre, Größengrenzen und Speichern wie im Editor, offene Boards sehen die Änderung sofort. Sync-Server unverändert; neue optionale Env `SYNC_INTERNAL_URL` (im Stack `ws://sync:3001`)
- **Zugang:** Workspace-API-Tokens (`wyt_…`, nur SHA-256-Hash, Ablauf wählbar, anlegen/widerrufen nur Owner/Admin, höchstens 20 aktive, einmal angezeigt samt Befehl für Claude Code) und **OAuth 2.1 für den claude.ai-Connector** (`@better-auth/oauth-provider`: dynamische Registrierung, PKCE, Audience-Prüfung, Discovery unter `/.well-known/…`, Zustimmungsseite mit Workspace-Wahl, Weiterleitungs-Host und Warnung bei unbekannten Hosts). Gesperrte Workspaces, entfernte Mitglieder, Widerruf und Ablauf → sofort 401
- **Grenzen** in `TECH_LIMITS.mcp*` (Anfragen je Token/Workspace, Schreibvorgänge, Stickies je Aufruf, Mindmap-Größe, Ausgabegröße), Eingaben mit Zod; **Protokoll** je Werkzeug ohne Inhalte
- **Einstellungen → „Claude“** (DE/EN): Connector-Adresse mit Anleitung, eigene verbundene Apps trennen, API-Tokens, Hilfe mit Beispielen
- Datenschutzerklärung (Abschnitt 5) und AVV (Ziffer 5): Zugriff des eigenen Claude des Kunden auf Weisung, Anthropic nicht unser Unterauftragsverarbeiter. DEPLOYMENT §11 mit Anleitung zum Verbinden
- Migration `0009_mcp` (rein additiv). Plan-Funktion `mcp` bis zum Billing für alle
- Tests: Unit (Werkzeuge mit Dokumenten im Speicher: Platzierung, Frames, Rechte, Sperre, Budget, Eingabegrenzen, Gliederung, Suche; OAuth-Host-Einstufung), DB (Tokens: Hash, Widerruf, Ablauf, Rolle live, entfernte Mitglieder, Sperre, Limit; OAuth: Audience, Workspace, Trennen, Sperre), E2E (`mcp.spec.ts`: Token anlegen → alle Werkzeuge über HTTP → Sticky erscheint live im offenen Board → Widerruf → 401; Mitglied ohne Admin-Rechte; claude.ai-Connector mit Anmeldung, Zustimmung, PKCE, MCP-Aufruf, Trennen; fremde Weiterleitung mit Warnung)

Neue Abhängigkeiten (nur Server, kein Browser-Bundle): `@modelcontextprotocol/sdk` 1.32.0 (offizielles MCP-SDK), `@better-auth/oauth-provider` 1.7.7 (OAuth-Provider passend zu Better Auth 1.7.7) – beide wie bei inhouseticket.

## Nur Firmen-E-Mail-Adressen für neue Konten (2026-10-19)

Auftrag Len. Entscheidung: `docs/adr/ADR-007-nur-firmen-adressen.md`.

- **Neue Konten nur mit Firmen-Adresse** – Freemail- und Wegwerf-Domains aus der gepflegten Liste (`freemail-domains.ts`, wie beim Domain-Beitritt) werden abgelehnt: Registrierung (sofort, ohne Mail), Google (Freemail-Google-Konto → zurück auf `/login` mit Meldung; Google Workspace mit Firmen-Domain geht), Einladungen (ganze Eingabe abgelehnt, Adressen genannt). Der Anmeldelink legt ohnehin keine Konten an
- **Harte Grenze im Datenbank-Hook** von Better Auth (`user.create.before`): kein Weg legt ein Freemail-Konto an, auch keine ältere offene Registrierung
- **Ausnahmen per Env:** `SUPERADMIN_EMAILS` und neu `TESTER_EMAILS` (optional, Test-Konten ohne Admin-Rechte); `compose.mittwald.yml`, `.env.example`, `DEPLOYMENT.md`
- **Bestehende Freemail-Konten bleiben nutzbar** (Anmeldung, Mitgliedschaften, alte Einladungen)
- Meldung DE/EN „Bitte nutze deine Firmen-E-Mail-Adresse.“, Feld „Firmen-E-Mail-Adresse“; AGB Ziffer 1 (geschäftliche Adresse, offene Prüffrage entfällt), Datenschutz (Registrierung)
- Tests: Unit (`isCompanyEmail`, `allowsNewAccount` mit Ausnahmen, `TESTER_EMAILS`), E2E (`firmen-adresse.spec.ts`: Registrierung, Datenbank-Hook über eine offene Freemail-Registrierung, Einladung mit Freemail und Test-Konto, Google-Fehlerweg; Domain-Beitritt meldet sich mit einem älteren Freemail-Konto an)

Neue Abhängigkeiten: keine.

## Images lokal bauen ohne GitHub Actions (2026-10-19)

- **`scripts/build-local.sh`**: führt die CI-Prüfungen lokal aus (format, lint, typecheck, unit, build, Migrationen, DB-Tests; E2E mit `--e2e`), baut web und sync aus `git archive HEAD` mit Docker Desktop (`linux/amd64`, gleiche Dockerfiles, `GIT_SHA`, Tags `sha-<kurz>` und `latest` wie der CI-Job `docker`, OCI-Labels für die Verknüpfung mit dem Repo) und pusht nach ghcr.io (`gh auth token | docker login … --password-stdin`). `--dry-run` baut ohne Login und Push, `--skip-checks` überspringt die Prüfungen. Zum Pushen: main, sauber, gepusht, Token mit `write:packages`. Beschreibung in `docs/DEPLOYMENT.md` §6

Neue Abhängigkeiten: keine.

## Sprint 7b abgeschlossen: AGB und AVV (Entwurf), OG-Bild (2026-10-19)

Auftrag Len. `/preise` bleibt offen (hängt an der Preisentscheidung in Sprint 8).

- **AGB (`/agb`) und AVV (`/avv`) als ENTWURF – anwaltlich prüfen**, aufgebaut nach den geprüften Texten von inhouseticket und auf wytboard zugeschnitten: Boards und Workspaces, Live-Zusammenarbeit, Gäste über Share-Links (Kunde verantwortlich, widerrufbar), Bilder auf dem Server mit 2 GB je Workspace, KI nur mit eigenem Anthropic-Schlüssel des Kunden (Kunde entscheidet, was übermittelt wird; wir reichen nur weiter), kostenloser Tarif mit den Grenzen der App, spätere kostenpflichtige Tarife ohne Preise, Löschen auf Anforderung per Mail. AVV mit mittwald als einzigem Unterauftragsverarbeiter, Anthropic nur auf Weisung mit dem Schlüssel des Kunden (kein Unterauftragsverarbeiter), TOMs nach dem tatsächlichen Stand (Verschlüsselung der KI-Schlüssel, HMAC-Zähler, Hashes für alle Codes, CSP mit Nonce, Rechteprüfung im Sync-Server, Logs ohne personenbezogene Daten, Sicherung derzeit nur über das Projekt-Backup – pg_dump folgt in Sprint 9). Offene Fragen für die Prüfung stehen als Kommentar in beiden Dateien. Rechtstexte nur deutsch, mit dem vorhandenen Hinweis für andere Sprachen; AVV mit Knopf „Drucken oder als PDF speichern“
- **Verlinkt:** Fußzeile der Website (AGB, AVV), Rechts-Links der App (AGB), Hinweis unter der Registrierung „Mit der Registrierung akzeptierst du die AGB und bestätigst, dass du wytboard beruflich nutzt“ (kein Häkchen), Datenschutzerklärung verweist auf den AVV statt „auf Anfrage“; beide Seiten in der Sitemap und mit Titeln für die Reichweitenmessung
- **OG-Bild** `/og.png` (1200 × 630, beim Build mit `next/og` erzeugt, Farben aus den Tokens – ein Test hält `og-palette.ts` und `tokens.css` gleich). Open Graph und Twitter-Karte (`summary_large_image`) auf allen Website-Seiten; Landingpages und Vorlagen setzen eigenen Titel, Beschreibung und `og:url` (`socialMetadata` in `lib/seo.ts`)
- **Sprintplan:** `SITE_INDEXABLE` (live seit 18.10.), Analytics, AGB/AVV (Entwurf) und OG-Bild abgehakt
- Tests: Unit (`socialMetadata`, Sitemap mit AGB/AVV, Palette = Tokens), E2E (AGB/AVV aus Fußzeile, Login und Registrierung, Sitemap; og:image, og:title und Twitter-Karte auf Startseite und Vorlagen, `/og.png` ist ein PNG mit 1200 × 630)

Neue Abhängigkeiten: keine (`next/og` gehört zu Next).

## Anmeldelink nur für vorhandene Konten (2026-10-19)

Auftrag Len. Entscheidung: Nachtrag in `docs/adr/ADR-005-registrierung-mit-bestaetigungslink.md`.

- **Der Anmeldelink legt kein Konto mehr an** (`disableSignUp` im Magic-Link-Plugin). Für eine Adresse ohne Konto zeigt die Anmeldeseite dieselbe Antwort („Schau in dein Postfach“, Text neutral formuliert); statt des Links kommt die Mail „Für diese Adresse gibt es noch kein wytboard-Konto“ mit „Jetzt registrieren“ (höchstens eine je Adresse in 15 Minuten). Entscheidung und Versand laufen nach der Antwort
- **Registrierung vorausgefüllt:** Der Link `/registrieren?next=…#email=…` trägt die Adresse im Fragment (nie im Server-Log); das Rücksprungziel, z. B. eine Einladung, bleibt erhalten
- Unverändert: Google legt Konten an; Einladungen ohne Konto laufen über „Registrieren“; ältere Konten ohne Passwort melden sich per Link an und legen eins fest
- Datenschutzerklärung ergänzt (Stand 19. Oktober 2026). Keine Migration, keine neue Env
- Tests: Unit (`magic-link-request.test.ts`: Konto → Link, kein Konto → Hinweis mit Registrierungslink, Limit je Adresse, Rücksprungziel), E2E (gleiche Antwort, Hinweis-Mail ohne Anmeldelink, keine zweite Mail, vorausgefülltes Formular, Registrierung mit Einladungsziel, danach kommt der Anmeldelink). Der E2E-Helfer `signIn` registriert neue Adressen jetzt über den Link aus der Hinweis-Mail; Konten ohne Passwort legt er direkt in der Datenbank an

Neue Abhängigkeiten: keine.

## Kein Cookie-Banner: Bestandsaufnahme, Widerspruch, Matomo gehärtet (2026-10-18)

Frage von Len: Braucht es mit cookielosem Matomo ein Banner? Nein – Begründung und Bestand im Nachtrag von `docs/adr/ADR-006-reichweitenmessung-und-indexierung.md`.

- **Bestandsaufnahme als E2E-Test** `e2e/speicher.spec.ts`: alle Website-Seiten laut Sitemap (samt Vorlagen) anonym, App anonym, Registrierung, Onboarding, Workspace, Einstellungen, Mitglieder, Papierkorb, Board mit Live-Verbindung, Share-Link als Gast, Sprachwahl, Google-Knopf. Erfasst Cookies (Name, Domain, HttpOnly, Laufzeit), local-/sessionStorage, IndexedDB, Cache-API, Service Worker und fremde Hosts; prüft gegen eine Allowlist. Ergebnis: Website anonym ohne jeden Eintrag, nur notwendige Cookies und zwei lokale Einträge nach Nutzer-Aktion, kein fremder Host außer Google nach Klick auf „Mit Google anmelden“. Die Tabelle hängt am Testergebnis
- **Matomo gehärtet:** `disableBrowserFeatureDetection` (keine Auflösung, Plugins, Client Hints), `disablePerformanceTracking` (keine Ladezeiten), weiter `disableCookies` und Do Not Track; kein Link-Tracking, kein Heartbeat. Die `/stat`-Allowlist verwirft Browser-Merkmale und Ladezeiten
- **Widerspruch:** Schalter „Messung auf diesem Gerät deaktivieren/aktivieren“ in der Datenschutzerklärung (Tastatur, Status wird vorgelesen, DE/EN) setzt das notwendige Cookie `wyt_optout=1` (400 Tage, gemeinsame Domain wie das Sprach-Cookie). Cookie, Do Not Track und Global Privacy Control werden im Root-Layout (Tracker nicht eingebunden), im Client vor Start und jedem Aufruf und in `/stat` (204, nichts weitergereicht) geprüft
- **Datenschutzerklärung (ENTWURF – anwaltlich prüfen):** Abschnitt 7 mit Härtung und Widerspruch samt Schalter, Abschnitt 8 mit vollständiger Tabelle (Name, Zweck, Laufzeit, Rechtsgrundlage) und Begründung ohne Banner
- **CLAUDE.md Regel 5** an Lens Entscheidung angepasst: cookieloses eigenes Matomo auf berechtigtem Interesse mit Widerspruch; alles andere nur mit Einwilligung
- Tests: Unit (Widerspruch per Cookie, DNT, GPC; später gesetzt und zurückgenommen; Cookie-Zeile; Allowlist ohne Merkmale), E2E (Bestandsaufnahme; Schalter per Tastatur, Cookie-Laufzeit, keine Aufrufe und kein `/stat.js` danach, Rücknahme; Widerspruch in der App, DNT und GPC im Browser und als Header; `/stat` verwirft Aufrufe mit Widerspruch; Tracker sendet keine Merkmale)

Neue Abhängigkeiten: keine.

## Reichweitenmessung mit Matomo und Indexierung zum Livegang (2026-10-18)

Sprint 7b, Plan freigegeben von Len. Entscheidung: `docs/adr/ADR-006-reichweitenmessung-und-indexierung.md`.

- **Matomo ohne Cookies für Website und App** (eigenes Matomo `analytics.klatxt.de`, Site 6, ein Funnel): Tracker `/stat.js` eingecheckt (Matomo 5.13.0, byte-gleich mit inhouseticket), Aufrufe an die eigene Route `/stat` auf beiden Hosts, serverseitig an Matomo weitergereicht – Allowlist der Parameter, IP gekürzt (IPv4 /16, IPv6 /48, Client-IP über `TRUSTED_PROXIES`), Token nur auf dem Server, 16 KB Body, 120 Aufrufe je IP und Minute, Do Not Track beachtet. CSP unverändert (`'self'`, Nonce)
- **Ein Client-Modul** `lib/analytics.ts` (`initMatomo`, `trackPage`, `trackEvent`), einmal im Root-Layout. Seitenaufruf je Routenwechsel ohne Doppelte; Adressen normalisiert (`/b/:id`, `/s/:id`, `/w/:id/…`, keine Parameter und Anker, auf der Website nur `utm_*`), generische Titel (`app.wytboard.com/Board`), fremde Referrer nur mit Herkunft
- **Events ohne personenbezogene Daten:** Marketing/CTA Click (header, hero, bottom, landing, vorlage), Account/Signup completed, Account/Login (Passwort), Board/Created (Vorlagen-Slug, eigene-vorlage, blank), Board/Shared, Team/Member invited (nur Anzahl), Collab/Session joined (Mitglied/Gast, einmal je Board), Export/png|svg|pdf|json. Keine Messung in Canvas-Interaktionen. Google- und Anmeldelink-Anmeldung werden nicht gezählt (nur mit Browser-Speicher erkennbar)
- **Indexierung:** App-Domain mit `X-Robots-Tag: noindex, nofollow` auf allen Antworten (Seiten, Share-Links, API, `/health`), API auf jedem Host; `robots.txt` der App-Domain sperrt nicht mehr (`Allow: /`), damit Google das noindex sieht. Website mit `SITE_INDEXABLE=true`: `Allow`, Sitemap-Verweis; `sitemap.xml` nur auf der Website (App-Domain 404), eigene Route statt `sitemap.ts`. sync.wytboard.com sendet den Header ebenfalls. Kanonische Adressen aller öffentlichen Seiten geprüft
- **Datenschutzerklärung (ENTWURF – anwaltlich prüfen):** Abschnitt 2 angepasst, neuer Abschnitt 7 „Reichweitenmessung mit Matomo“ (eigener Server bei mittwald, ohne Cookies, beide Hosts, normalisierte Adressen, generische Titel, Events ohne personenbezogene Daten, gekürzte IP, Do Not Track, lit. f, 12 Monate); folgende Abschnitte rücken nach (Cookies jetzt 8)
- Neue optionale Env (nur web): `MATOMO_URL`, `MATOMO_SITE_ID`, `MATOMO_TOKEN` (`packages/shared` env, `compose.mittwald.yml`, `.env.example`, `docs/DEPLOYMENT.md` §6 und §10)
- Tests: Unit (Normalisierung, Titel, Referrer, Anker, Reihenfolge und Doppelte der Aufrufe, kein Browser-Speicher, Parameter-Allowlist, IP-Kürzung, Client-IP, Env, robots/Sitemap je Host und Schalter, X-Robots-Tag-Regeln, Sync-Header), E2E mit nachgebautem Matomo (Website-Navigation ohne Doppelte, CTA-Klick und Übergang in die App, Registrierung, Board aus Vorlage, Live-Sitzung, kein Aufruf beim Zeichnen/Verschieben, Export, Share-Link und Gast, Einladung nur als Anzahl, keine IDs/Slugs/Tokens/E-Mails/Titel in Aufrufen, Proxy-Allowlist und Body-Grenze, X-Robots-Tag auf App/API/Share-Link und nicht auf Website, robots/Sitemap je Host, keine CSP-Verstöße mit geladenem Tracker)

Neue Abhängigkeiten: keine.

## Registrierung mit Bestätigungslink (2026-10-18)

Auftrag Len: „Name, E-Mail und Passwort, mit einem Bestätigungslink danach, um sich damit zum ersten Mal anzumelden.“ Entscheidung: `docs/adr/ADR-005-registrierung-mit-bestaetigungslink.md`.

- **Neue Seite `app.wytboard.com/registrieren`:** Name, E-Mail-Adresse, Passwort (gleiche Richtlinie und Feld wie „Passwort festlegen“, 10–128 Zeichen), Hinweis mit Link auf die Datenschutzerklärung. Antwort immer „Schau in dein Postfach“ – auch wenn es die Adresse schon gibt (keine Nutzer-Aufzählung)
- **Bestätigungsmail** (Sprache der Person) mit Link auf `/registrieren/bestaetigen` (Token im Fragment, 24 Stunden, einmal nutzbar). Die Seite zeigt beim Aufruf nur ein Formular (Link-Scanner lösen nichts aus); erst mit dem Passwort der Registrierung entsteht das Konto (bestätigte Adresse, Name, Passwort), dann angemeldet → App → Onboarding bzw. Domain-Beitritt wie bisher. Falsches Passwort: allgemeine Meldung, nach 5 Fehlversuchen ist der Link gesperrt. Schützt vor dem Vorab-Anlegen fremder Konten
- **Vorhandenes Konto:** keine Registrierung, sondern Mail „Du hast schon ein wytboard-Konto“ mit Links zur Anmeldung und zu „Passwort vergessen“ (höchstens eine je Adresse in 15 Minuten)
- **Anmeldeseite:** Passwort bleibt der Hauptweg, darunter „Ohne Passwort per Link anmelden“ (vorher „Anmeldelink senden“) und Google, unten „Noch kein Konto? Registrieren“. Einladungsseite ebenfalls mit „Registrieren“; das Rücksprungziel (`next`) geht durch den ganzen Ablauf. „Kostenlos starten“ auf der Marketing-Site führt zur Registrierung
- **Technik:** Better-Auth-Plugin mit `/api/auth/register` und `/api/auth/register/confirm` (IP-Limits, Origin-/CSRF-Prüfung, scrypt-Hasher, Datenbank-Hooks und Sitzungs-Cookie von Better Auth). Limits in `TECH_LIMITS`: je IP 5 Registrierungen pro Minute, je Adresse 3 in 15 Minuten (HMAC), 10 Bestätigungen je IP und Minute. Abgelaufene Registrierungen räumt jede Registrierung und Bestätigung mit weg
- Migration `0008_pending_registration` (rein additiv): Tabelle `pending_registration` (Adresse klein geschrieben und eindeutig, Name, Passwort-Hash, Token-Hash, Fehlversuche, Ablauf). Keine neue Env
- **Datenschutzerklärung:** Registrierung, offene Registrierung (24 Stunden, Löschung), Hinweis-Mail bei vorhandenem Konto (lit. f), Speicherdauer. Stand 18. Oktober 2026
- Texte DE/EN
- Tests: Unit (Ablauf Registrierung und Bestätigung, Link-Aufbau mit `safeNext`, Schemas, Mail mit Zusatzlink), DB (Kleinschreibung, Ersetzen, Ablauf und Aufräumen, Sperre nach 5 Fehlversuchen, einmal einlösbar auch bei Gleichzeitigkeit), E2E (Registrieren → Mailpit → falsches/richtiges Passwort → Onboarding mit Name, Link verbraucht, Scanner-Aufruf ändert nichts; Sperre; vorhandenes Konto mit gleicher Antwort und einer Mail; Einladung + Registrieren; Domain-Beitritt nach Registrierung; Anmeldelink, Google und Registrieren auf der Anmeldeseite; axe hell/dunkel; Tastatur; ohne JavaScript per POST). E2E-Helfer auf den neuen Knopftext umgestellt; E2E setzt Platzhalter für `GOOGLE_CLIENT_ID/SECRET`, damit der Google-Knopf erscheint

Neue Abhängigkeiten: keine.

## Datenschutzerklärung nachgezogen (2026-10-18)

Freigabe Len. Beschreibt nur, was der Code tut (ADR-002, ADR-003, ADR-004); noch nicht anwaltlich geprüft (Backlog).

- **Domain-Beitritt** (Abschnitt 3 und 4): gespeicherte Domain der Admin-Adresse, Kollegen mit bestätigter Adresse sehen den Workspace-Namen und treten nur per Klick bei, Mail mit Name und Adresse an Owner und Admins; Rechtsgrundlage lit. b und f
- **Neuer Abschnitt 6 „Verwaltung durch den Betreiber“:** was die Betreiber-Übersicht je Workspace zeigt (Owner-Name und -E-Mail, Kennzahlen, nie Inhalte), Zweck (Verwaltung, Missbrauch, Sperren, Löschen), Folgen von Sperren und Löschen, Rechtsgrundlage lit. b und f. Folgende Abschnitte rücken um eins nach (Cookies jetzt 7)
- **Sicherheit** (Abschnitt 4): Zähler je IP und je E-Mail-Adresse als HMAC, weitere Zähler nur mit internen Kennungen (höchstens ein Tag), Speicher-Kontingent 2 GB je Workspace, Logs ohne Adressen, Passwörter, Tokens oder Inhalte
- Gast-Cookie `wyt_guest`, Sprach-Cookie, Passwort und Google waren schon beschrieben. Stand 18. Oktober 2026

## Sicherheitshärtung nach der Prüfung vom 17.10. (2026-10-17)

Alle Befunde der Sicherheitsprüfung vom 17.10. (1 hoch, 7 mittel, 6 niedrig), Freigabe Len. Entscheidungen: `docs/adr/ADR-004-sicherheitshaertung.md`.

- **Hoch – Bilder fremder Boards:** „Endgültig löschen“ entfernte die Dateien eines Boards immer, auch eines aktiven (die Datenbank löschte nur Boards im Papierkorb). Jetzt nur, wenn wirklich eine Zeile gelöscht wurde (`deleteBoardForever` mit `returning()`)
- **Dashboard-Rechte:** Umbenennen, Verschieben und Wiederherstellen brauchen die effektive Board-Rolle ab Editor und beachten die Workshop-Sperre; Papierkorb und endgültig Löschen nur Board-Owner (Workspace-Owner/-Admin) oder wer das Board angelegt hat (`canManageBoard`). Sonst „Dafür fehlen dir die Rechte an diesem Board.“
- **Offene Weiterleitung:** `safeNext` ließ `/\t/evil.example` durch. Jetzt keine Steuerzeichen, keine Backslashes (auch kodiert), Parsen mit `new URL` und nur gleicher Ursprung (für `next` und `back`)
- **Sync-Server:** Stand höchstens `boardDocumentMaxBytes` (Update abgelehnt, Schließcode 4413, Hinweis „Board zu groß“); Budget je Verbindung (`syncMessagesPerWindow`/`syncBytesPerWindow` in 10 s, sonst 4420); aktuelle Board-Rolle beim Connect und bei jeder Prüfung aus der Datenbank – geänderte Rolle gilt sofort, der Browser lädt neu (4409); DB-Fehler gilt nie als Zugang (1013, später neu verbinden); Cursor nur für eigene Client-IDs, Name aus dem Ticket; jedes Ticket nur einmal (`jti`); `/health` ohne Zahl offener Räume
- **Sicherheits-Header:** CSP mit Nonce je Anfrage und `'strict-dynamic'` (Proxy), `frame-ancestors 'none'`, `connect-src` mit dem Sync-Server, dazu `X-Content-Type-Options`, `Referrer-Policy`, `Permissions-Policy`, `X-Frame-Options: DENY`, COOP. Zod läuft im Browser ohne JIT (sonst meldet die CSP den eval-Test)
- **Speicher-Kontingent:** 2 GB je Workspace für Bilder und Versionen (`workspaceStorageMaxBytes`), darüber 507 mit eigener Meldung beim Hochladen und beim Sichern einer Version; automatische Versionen fallen dann weg. Höchstens 30 Bild-Uploads je Person und Minute
- **Domain-Beitritt:** gepflegte Freemail-/Wegwerf-Liste (`packages/shared/src/freemail-domains.ts`, ~880 Domains inkl. Länder-Varianten wie `hotmail.co.uk`); Freigeben nur mit bestätigter Adresse; Owner und Admins bekommen eine Mail, wenn jemand über die Domain beitritt
- **Gäste:** Die Kennung vergibt der Server (signiertes Cookie `wyt_guest`, 30 Tage) – Kommentar-Limit und Voting lassen sich nicht mehr mit selbst gewählten Kennungen umgehen
- **Kleinere Härtungen:** Bodies auch ohne Content-Length nur bis zur Grenze gelesen (`readBody`/`readJson`); Better Auth bestimmt die Client-IP hinter dem Proxy (`TRUSTED_PROXIES`, Vorgabe private Netze); die Rate-Limit-Map räumt auf
- Keine Migration. **Neue optionale Env `TRUSTED_PROXIES`** (web; leer = private Netze)
- Texte DE/EN; Datenschutzerklärung nennt das Gast-Cookie
- Tests: Unit (Board-Rechte, `safeNext` mit `\t`/`\n`/`\r` und kodierten Varianten, Ticket-`jti`, Sync: Größengrenze, Budget, Einmal-Ticket, Rolle geändert, DB-Fehler, Cursor-Fälschung, `/health`; CSP-Aufbau, Body-Grenze bei Chunked, Gast-Kennung, Freemail-Liste, `TRUSTED_PROXIES`, Aufräumen der Zähler), DB (endgültig löschen nur aus dem Papierkorb, Speicher je Workspace, Share-Link-Rolle, Domain-Beitritt meldet Neubeitritt); E2E: Header und Nonce, keine CSP-Verstöße auf Startseite, Login und Live-Board, Admin-Mail beim Domain-Beitritt

Neue Abhängigkeiten: keine.

## Betreiber-Übersicht /admin (2026-10-17)

Zwischen den Sprints, Auftrag Len („genauso wie bei inhouseticket“). Entscheidung: `docs/adr/ADR-003-betreiber-uebersicht.md`.

- **`app.wytboard.com/admin` – „Betreiber-Übersicht“** nur für Adressen in der neuen Env `SUPERADMIN_EMAILS` (kommagetrennt, leer = niemand). Alle anderen bekommen 404, auch Abgemeldete (keine Weiterleitung zum Login). Danach gilt die Passwort-Pflicht, Server Actions prüfen erneut. `noindex`, App-Domain in robots.txt gesperrt, nicht in der Sitemap
- **Kennzahlen:** Workspaces, Personen, Boards (ohne Papierkorb und Vorlagen), aktive Personen (Sitzung in den letzten 7 Tagen). **Tabelle** neueste zuerst, Suche nach Name, Slug, Domain und Owner-E-Mail, 50 je Seite: Name/Slug, Domain, Plan, Owner (Name, E-Mail), Mitglieder (+ offene Einladungen), Boards (+ Papierkorb), Speicher (Assets), KI-Aktionen im Monat, letzte Änderung, angelegt. Nie Board-Titel, Inhalte, Kommentare oder Dateien
- **Sperren/Entsperren:** Mitglieder sehen „Workspace gesperrt“ statt der Boards (mit Kontakt und ihren anderen Workspaces), APIs antworten 403 `workspace_locked`, kein Sync-Ticket, der Sync-Server trennt offene Verbindungen, Share-Links gelten als ungültig, kein Domain-Beitritt. Entsperren stellt alles wieder her
- **Löschen** nur mit exakt eingetipptem Slug: Workspace samt Boards, Versionen, Kommentaren, Assets, Share-Links, Einladungen und KI-Verbrauch (Cascade), Dateien unter `ASSETS_DIR/<workspaceId>/` mit. Konten der Mitglieder bleiben. Log nur mit IDs
- Einzige Ausnahme von der Mandantentrennung in `packages/db/src/queries/admin.ts`, nur nach `requireSuperadmin()`
- Migration `0007_workspace_locked` (rein additiv): Spalte `workspace.locked_at`. **Neue Env `SUPERADMIN_EMAILS`** (web; optional, ohne Wert ist /admin für alle 404)
- Texte DE/EN, per Tastatur bedienbar, axe (WCAG 2.1 AA) hell und dunkel
- Tests: Unit (Env-Parsing, `requireSuperadmin`: abgemeldet/fremd/unbestätigt → 404, Betreiber → Passwort-Pflicht; Asset-Ordner löschen), DB (Kennzahlen, Suche inkl. `%`, Seiten, keine Inhalts-Spalten, Sperre schließt Share-Links und Domain-Beitritt, Löschen nur mit Slug und mit Cascade); E2E: Kundin und Abgemeldete → 404 ohne Umleitung, Betreiber sieht Zeile mit Kennzahlen ohne Board-Titel, Sperren per Tastatur → Kundin sieht „Workspace gesperrt“, Board-Seite ebenso, API und Ticket 403; Entsperren → Boards wieder da; falscher Slug → nichts gelöscht, richtiger → gelöscht, Kundin 404

Neue Abhängigkeiten: keine.

## Beitritt über die Firmen-Domain (2026-10-17)

Zwischen den Sprints, Auftrag Len (Vorbild inhouseticket). Entscheidung: `docs/adr/ADR-002-beitritt-ueber-firmen-domain.md`.

- **Mitglieder-Seite:** Owner und Admins schalten „Kollegen mit @firma.de dürfen beitreten“ ein. Die Domain ist immer die der eigenen Adresse, Vorgabe aus. Freemail-Anbieter (gmail, gmx, web.de, t-online, outlook, hotmail, yahoo, icloud, proton … – Liste `FREEMAIL_DOMAINS` in `@wytboard/shared`, Subdomains eingeschlossen) gehen nicht, der Schalter ist dann gesperrt und erklärt warum. Hat ein anderer Workspace die Domain schon, kommt „gehört schon zu einem anderen Workspace“. Ausschalten löscht die Domain, bestehende Mitglieder bleiben
- **Onboarding:** Wer ohne Mitgliedschaft kommt und dessen Domain ein Workspace beansprucht, sieht zuerst „Dein Team arbeitet schon in „X“.“ mit „Beitreten“ und „Trotzdem eigenen Workspace anlegen“. Bestehende Nutzer finden „Beitreten: X“ im Workspace-Umschalter. Beitritt nur per Klick, als `member`; eine Vorlage aus „Vorlage verwenden“ bleibt erhalten
- **Serverseitig:** Sitzung, Passwort (wie bei Einladungen erst „Passwort festlegen“) und bestätigte Adresse (Magic Link und Google gleich); die Datenbank prüft in derselben Transaktion, dass der Workspace die Domain noch beansprucht. Eine Domain gehört höchstens einem Workspace (Unique-Bedingung). Eine Mitglieder-Grenze je Plan gibt es nicht. Logs ohne Adresse oder Domain
- Migration `0006_workspace_domain` (rein additiv): Spalte `workspace.domain` (unique, Check auf Kleinschreibung). Keine neuen Umgebungsvariablen
- Texte DE/EN
- Tests: Unit (Domain einer Adresse, Freemail inkl. Subdomains), DB (Freemail abgelehnt, Kleinschreibung, eine Domain je Workspace, Beitritt nur mit passender Adresse auch bei bekannter Workspace-ID, Rolle `member`, Owner bleibt Owner, Ausschalten sperrt den Beitritt, freigegebene Domain wieder beanspruchbar); E2E: Admin schaltet per Tastatur ein → zweites Konto derselben Domain sieht das Angebot, ohne Klick kein Mitglied, „Beitreten“ → Mitglied; dunkel: „Trotzdem eigenen Workspace“, Domain schon vergeben, Beitritt über den Umschalter; Ausschalten → kein Angebot; Freemail-Admin → Schalter gesperrt. axe (WCAG 2.1 AA) auf Onboarding-Angebot und Mitglieder-Seite, hell und dunkel

**Neue Abhängigkeit (nur Tests):** `@axe-core/playwright` 4.13.0 – Barrierefreiheitsprüfung in den E2E-Tests (axe-core war schon über `eslint-plugin-jsx-a11y` im Lockfile). Nicht im Browser-Bundle, nicht im Docker-Image.

## Fix: Passwort-Anmeldung ohne Passwort, sichtbare Fehlermeldung (2026-10-17)

Fehlerbericht Len: Konto vorhanden, aber noch ohne Passwort. E-Mail + Passwort eingegeben, mehrmals „Anmelden“ – es sah aus, als lade die Seite neu und nichts passiere. Die Meldung stand zwar da, aber als normaler Fließtext und wurde übersehen.

- **Eine neutrale Meldung** bei jeder abgelehnten Passwort-Anmeldung (falsches Passwort, unbekannte Adresse, Konto ohne Passwort): „E-Mail-Adresse oder Passwort stimmt nicht. Falls dein Konto noch kein Passwort hat, haben wir dir gerade einen Link geschickt, mit dem du eins festlegst.“ (DE/EN). Keine Nutzer-Aufzählung
- **Automatischer Anmeldelink für Konten ohne Passwort:** After-Hook auf Better Auths `/sign-in/email` (bei 401). Hook statt eigenem Endpunkt, weil Better Auths Anmeldung samt Cookies, IP-/Adress-Limits und Zeitausgleich unverändert bleibt und nur eine Nebenwirkung dazukommt. Die Prüfung läuft erst **nach** der Antwort (Next `after`) – Status, Antwort und Laufzeit sind in allen drei Fällen gleich. Gehört die Adresse zu einem Konto ohne Passwort, geht ein Magic Link (bestehender Mechanismus, Token gehasht, 15 Minuten) mit eigenem Text raus („Du hast noch kein Passwort – mit diesem Link meldest du dich an und legst eins fest“, DE/EN); er führt über `/passwort-festlegen` zum ursprünglichen Ziel. Unbekannte Adressen und Konten mit Passwort bekommen nichts. Höchstens **1 Mail je Adresse in 15 Minuten** (`TECH_LIMITS.noPasswordLinkMailsPerEmail`/`noPasswordLinkMailWindowMs`), immer aktiv. Der Mailtext lässt sich von außen nicht anfordern (Markierung per `AsyncLocalStorage`, kein Request-Feld). Log ohne Adresse
- **Fehlermeldung deutlich sichtbar:** neue Komponente `FormError` – Rahmen, getönte Fläche, Symbol, neue Tokens `danger`/`danger-surface`/`danger-border` (hell und dunkel, WCAG AA). Auf der Anmeldeseite bekommt die Meldung den Fokus, wird bei jedem Fehlversuch neu aufgebaut und neu angesagt (kurze Bewegung nur bei `prefers-reduced-motion: no-preference`), das abgelehnte Passwort wird geleert. Darunter der Knopf **„Anmeldelink an diese Adresse senden“**. Dieselbe Box in „Passwort festlegen“, „Neues Passwort“, „Passwort vergessen“ und Einstellungen → Passwort
- **Robust vor der Hydrierung:** Alle Passwort-Formulare (Anmelden, Passwort festlegen, Neues Passwort, Passwort vergessen, Einstellungen) haben `method="post"` – ein natives Absenden legt das Passwort nie in die URL –, und die Absende-Knöpfe sind gesperrt, bis die Seite hydriert ist (`useHydrated`). Felder der Anmeldeseite sind unkontrolliert, Eingaben vor der Hydrierung bleiben stehen
- Tests: Unit (Konto ohne Passwort → Mail, mit Passwort → keine, unbekannt → keine, Limit je Adresse und Fenster, Passwort-Erkennung wie Better Auth); E2E: Konto ohne Passwort → Passwort-Anmeldung → Box mit Fokus, zweiter Versuch baut sie neu auf, genau eine Mail mit eigenem Text → Knopf „Anmeldelink an diese Adresse senden“ → Link → Passwort festlegen → App → danach Passwort-Anmeldung; keine Mail für Konto mit Passwort und unbekannte Adresse; ohne JavaScript `method="post"` und gesperrter Knopf

Neue Abhängigkeiten: keine.

## Passwort für jedes Konto (2026-10-16)

Zwischen den Sprints, Auftrag Len: Jedes Konto hat E-Mail-Adresse und Passwort; wer über einen Anmeldelink kommt, legt ein Passwort fest; in den Einstellungen gibt es „Passwort zurücksetzen“.

- **Bestand vorher:** Anmeldung nur per Magic Link (auch über Einladungen) und optional Google. Die Better-Auth-Tabelle `account` hatte die Spalte `password` schon – **keine Migration nötig**
- **Better Auth `emailAndPassword`** eingeschaltet: Registrierung per Passwort aus (`disableSignUp`) – Konten entstehen weiter nur über Magic Link, Einladung oder Google, die Adresse ist damit bestätigt. Länge 10–128 Zeichen, keine Zusammensetzungsregeln (Werte in `TECH_LIMITS`, Zod-Schemas in `@wytboard/shared` für Client und Server)
- **Pflichtseite „Passwort festlegen“** (`/passwort-festlegen`): Wer angemeldet ist, aber kein Passwort hat, kommt serverseitig an keiner App-Seite und keiner Server Action vorbei (`requireUser`), die API antwortet mit 403 `password_required`, die Einladungsseite leitet vor dem Beitreten dorthin. Danach geht es zum ursprünglichen Ziel weiter. Bestehende Konten ohne Passwort trifft das bei der nächsten Anmeldung. Gäste per Share-Link sind keine Konten und bleiben unberührt
- **Anmelden:** E-Mail + Passwort ist der Hauptweg, „Anmeldelink senden“ und Google bleiben darunter. Falsches Passwort und unbekannte Adresse bekommen dieselbe Meldung
- **Passwort vergessen** (`/passwort-vergessen` → Mail → `/passwort-neu`): Link 30 Minuten gültig, einmal nutzbar, Token nur als Hash in der Datenbank. Das Token steht im **Fragment** (`#token=…`), erreicht also nie einen Server-Log oder Referer, und verschwindet nach dem Laden aus der Adresszeile. Antwort immer gleich, ob es die Adresse gibt oder nicht. Nach dem Zurücksetzen sind **alle** Sitzungen beendet. Mail zweisprachig wie die übrigen (Sprache der anfragenden Person)
- **Einstellungen → Passwort** (persönlich, oben auf der Einstellungsseite jedes Workspaces; der eigene Name in der Kopfzeile führt hin): Passwort ändern (aktuelles + neues + Wiederholung) beendet alle anderen Sitzungen; „Passwort zurücksetzen“ schickt den Link an die eigene Adresse
- **Sitzungen sofort ungültig:** Die Server-Seiten lesen die Sitzung jetzt immer aus der Datenbank statt bis zu 5 Minuten aus dem Cookie-Cache – beendete Sitzungen gelten sofort nicht mehr (eine indizierte Abfrage mehr je Seitenaufruf)
- **Rate-Limits:** je IP über Better Auth (Anmelden 10/min, Reset-Anfrage 5/min, Reset 10/min) und je Adresse (10 Anmeldeversuche bzw. 3 Reset-Mails in 15 Minuten), live wie bisher mit `RATE_LIMITS=on`; Passwortwechsel und Reset-Mail aus den Einstellungen je Person immer
- **Formulare:** `autocomplete` (`username`, `current-password`, `new-password`), Anzeigen/Verbergen-Knopf mit `aria-pressed` und Feldnamen, per Tastatur bedienbar, sichtbarer Fokus, nur Design-Tokens. Fehler bleiben stehen, ohne dass die Felder geleert werden
- **Logs:** Better Auth schreibt nur „Invalid password“ / „User not found“ ohne Adresse; Tokens und Passwörter werden nirgends protokolliert
- Tests: Schemas und Limits, Weiterleitung ohne Passwort in `requireUser`, Fehlertexte DE/EN, DB-Test „hat Passwort“ (nur Passwort-Konto mit Hash, nie fremde Konten); E2E: Link-Anmeldung → Pflichtseite (auch bei direktem Aufruf, API 403) → App → Anmeldung mit Passwort, Einladungslink → Passwort → Beitritt, Wechsel in den Einstellungen beendet die andere Sitzung, Zurücksetzen per Mail (einmal nutzbar, beendet alle Sitzungen, keine Aufzählung), Anmeldeseite. Der Anmelde-Helfer der übrigen E2E-Tests legt das Passwort mit fest; komplette E2E-Suite grün

Neue Abhängigkeiten: keine (Hashing mit scrypt aus Better Auth).

## Englische Oberfläche, Sprachumschalter DE | EN (2026-10-16)

Zwischen den Sprints, Auftrag Len: Englisch als zweite Sprache auf wytboard.com und app.wytboard.com. Deutsch bleibt Vorgabe.

- **Umschalter DE | EN** in der Kopfzeile der Marketing-Seiten und des Workspaces (Dashboard, Papierkorb, Mitglieder, Einstellungen), oben rechts auf Anmelden, Onboarding, Einladung und der Gast-Seite eines Share-Links. Ein Formular mit zwei Knöpfen und Server Action: funktioniert ohne JavaScript, per Tastatur, mit sichtbarem Fokus und `aria-pressed`; nur Design-Tokens
- **Sprache serverseitig aus einem Cookie** (`wytboard_lang`, ein Jahr, `HttpOnly`, `SameSite=Lax`). Domain wie das Anmelde-Cookie (`COOKIE_DOMAIN`, live `wytboard.com`), sonst aus `APP_URL`/`MARKETING_URL` abgeleitet – die Wahl gilt auf beiden Domains. Keine Weiterleitung nach `Accept-Language`, Crawler sehen Deutsch. `<html lang>`, `og:locale`, Datumsformate (`de-DE`/`en-GB`) und das `lang` der Mails folgen der Sprache
- **`messages/en.json`** vollständig: Kopf, Navigation, Fuß, Startseite, Vorlagen-Galerie und -Seiten, SEO-Landingpages (inkl. Meta-Texte und FAQ als strukturierte Daten), Anmelden, Onboarding, Einladung, Dashboard, Papierkorb, Mitglieder, Einstellungen, Board-Editor (Werkzeuge, Kontextleiste, Teilen, Kommentare, Versionen, Export/Import, Workshop, Timer, Voting, Präsentation, KI-Panel, Meldungen, Fehler) und die Mails (Anmeldelink, Einladung, Erwähnung). Namen und Beschreibungen der 20 Startvorlagen über `templateCatalog`
- **Rechtstexte** (Impressum, Datenschutz) bleiben deutsch; auf Englisch steht davor der Hinweis, dass nur die deutsche Fassung verbindlich ist, der Text selbst ist als `lang="de"` ausgezeichnet
- **Technik:** `@/i18n` (Wörterbücher, `translate`), `@/i18n/server` (`getLocale`/`getT`, je Anfrage einmal gelesen), `@/i18n/client` (`useT`), `@/i18n/locale-context` (nur die Sprache – das Root-Layout lädt so auf Marketing-Seiten keine Wörterbücher in den Browser). Statische `metadata` mit Texten wurden zu `generateMetadata`. Engine-Texte kommen weiter aus der Web-App (`labels`)
- Bestand vorher: Die Texte standen schon fast vollständig in `de.json` (≈ 690 Schlüssel, ein synchrones `t()`); hart im Code standen nur die Rechtstexte und Vorlagennamen aus `packages/templates`
- Tests: `en.json` hat genau die Schlüssel und Platzhalter von `de.json` (zusätzlich erzwingt der Typ die Vollständigkeit), deutscher Vorlagen-Katalog = `packages/templates`, Cookie-Domain; E2E: Umschalten per Tastatur und ohne JavaScript, Wahl bleibt über Seiten erhalten, Rechtstext-Hinweis, 375 px auf Englisch ohne horizontales Scrollen, Anmeldeseite, Dashboard, Vorlagen-Picker und Board-Editor auf Englisch. Komplette E2E-Suite grün
- Mobil (< 640 px) entfällt in der Marketing-Kopfzeile der Textlink „Anmelden“ zugunsten des Umschalters; „Kostenlos starten“ führt weiter zur Anmeldung

Neue Abhängigkeiten: keine. Board-Seite: + ca. 12 KB gzip für das zweite Wörterbuch.

## Sprint 7a – Startseite, Vorlagen, SEO-Seiten, Impressum und Datenschutz (2026-10-13)

Sprint 7 ist geteilt: 7a jetzt, 7b (AGB, AVV, Matomo, Preise, Livegang) folgt. wytboard.com bleibt bis dahin **noindex**.

- **Startseite** mit lebenden Produktausschnitten statt Screenshots (Auftrag `docs/SPRINT7-STARTSEITE.md`): Im Hero-Browserrahmen (`app.wytboard.com`) erscheinen Stickies, zwei Beispiel-Cursor bewegen sich, ein Pfeil verbindet zwei Karten, die KI-Zeile tippt „Erstelle eine Kampagnen-Roadmap Q1“ und drei Phasen bauen sich auf. Dazu „So funktioniert’s“ (Vorlage wählen, live arbeiten, exportieren), Einsatzbereiche als zugängliche Tabs, sechs Funktionskacheln mit Mini-Animation, Vertrauen, Vorlagen-Teaser, FAQ, Abschluss-CTA. Nur belegbare Angaben (20 Vorlagen, kostenloser Tarif mit 3 Boards, Hosting bei mittwald), Beispielnamen erkennbar („Max Muster“)
- **Technik der Animationen:** reines HTML/CSS mit Design-Tokens, animiert nur `transform`/`opacity`, ein kleiner Client-Baustein startet Szenen erst im Bild – und erst nach der ersten Interaktion oder 4 s, damit der erste Eindruck ruhig und vollständig ist. Endzustand ist der Normalfall: ohne JavaScript und bei reduzierter Bewegung statisch sichtbar. Ausschnitte `aria-hidden`, Beschreibung als Text. Keine neuen Abhängigkeiten, keine externen Ressourcen
- **Vorlagen-Seiten:** `/vorlagen` (nach Kategorie) und `/vorlagen/<slug>` mit Vorschau, die der Server als SVG zeichnet (Export-Renderer aus 5b, Farben aus CSS-Variablen – folgt hell/dunkel, ohne JavaScript, crawlbar). „Vorlage verwenden“ führt über Login und ggf. Workspace-Anlage direkt in den Picker mit vorausgewählter Vorlage (`app.wytboard.com/neu?vorlage=…`)
- **SEO-Landingpages:** `/online-whiteboard`, `/mindmap-online`, `/kanban-board-online`, `/flussdiagramm-online`, `/miro-alternative` (nur Fakten über wytboard, kein Logo)
- **SEO-Technik:** Sitemap (alle Seiten und Vorlagen), robots.txt je Host, JSON-LD (Organization, SoftwareApplication, FAQPage), Open-Graph-Texte, Favicon. Neuer optionaler Schalter `SITE_INDEXABLE` (Standard aus); die App-Domain ist nie indexierbar
- **Impressum und Datenschutz** (vorgezogen, weil die App seit dem 12.10. ohne live war): Betreiber wie inhouseticket, Datenschutzerklärung für wytboard neu geschrieben (u. a. Live-Zusammenarbeit, Gäste, KI nur nach Opt-in über Anthropic) – **noch nicht anwaltlich geprüft**. Links auch in Login und Workspace
- **Fehler vermieden:** Statisch erzeugte Seiten hätten die App-Adresse des Docker-Builds (localhost) eingefroren; Marketing-Seiten werden deshalb zur Laufzeit gerendert
- Lighthouse (lokal, Produktions-Build): Desktop 100 / 100 / 100, mobil Performance 94–97, Accessibility 100, Best Practices 100; SEO bis zum Livegang absichtlich wegen noindex niedrig
- Tests: Server-SVG für alle Vorlagen (ohne feste Farben), Sitemap/robots; E2E: Startseite 1440 px hell und 375 px dunkel ohne horizontales Scrollen, reduzierte Bewegung und ohne JavaScript, Tabs per Tastatur, Vorlagen-Seiten ohne JavaScript, „Vorlage verwenden“ für neue Nutzer, Landingpages, Rechtstexte, noindex/robots/Sitemap

Neue Abhängigkeiten: keine.


## Sprint 6 – KI (wytAI) (2026-10-13)

- **Nur Claude, eigener Schlüssel je Workspace** (Entscheidung Len): Unter „Einstellungen“ im Workspace hinterlegt ein Admin den Anthropic-API-Schlüssel des Workspaces. Er wird bei Anthropic geprüft (Modell-Info, kostet keine Tokens), **verschlüsselt** gespeichert (AES-256-GCM, Schlüssel per HKDF aus `AUTH_SECRET` – keine neue Pflicht-Variable) und nie wieder angezeigt, nur „sk-ant-…WXYZ“. Entfernen schaltet die KI aus. Die KI-Kosten laufen über das Anthropic-Konto des Workspaces
- **Opt-in je Workspace:** Einschalten nur durch Admins und nur mit hinterlegtem Schlüssel; Zeitpunkt und Person werden gespeichert. DSGVO-Hinweis: übertragen werden nur die Anfrage und die Texte der ausgewählten Formen – keine Namen, E-Mail-Adressen, Autor-Angaben oder Bilder
- **KI-Panel** (Seitenleiste „KI“, nur Workspace-Mitglieder mit Bearbeiten-Recht, keine Share-Link-Gäste): Anfrage mit Format „Automatisch / Mindmap / Flowchart / Kanban / Stickies in Gruppen / Roadmap“ und Beispielen → fertiges Board, mittig eingefügt, ein Undo-Schritt. Mit Auswahl: **Clustern** (Formen in benannte Frames, neben die alten Frames), **Zusammenfassen** (Frame mit Stichpunkten neben der Auswahl), **Ideen ergänzen** (Stickies in der Auswahlfarbe). Fortschritt, Abbrechen, verständliche Fehler (auch „Schlüssel abgelehnt“)
- **Die KI liefert eine Beschreibung, keine Koordinaten:** Structured Output (Zod-Schema) mit Mindmap-Baum, Mermaid-Text, Kanban-Spalten, Gruppen oder Phasen; das Layout machen die vorhandenen Bausteine (Draft aus den Vorlagen, Mermaid-Import aus 4b). Kaputte Antworten fallen bei der Prüfung auf
- **`packages/ai`:** Claude über das offizielle SDK (`claude-opus-5-5`, Streaming, Effort „medium“, serverseitiger Fallback bei Ablehnung), Test-Anbieter für E2E (`AI_FAKE=1`). Board-Inhalte gehen als markiertes Material an das Modell, nicht als Anweisung
- **API** `GET/POST /api/boards/:id/ai`: Rechte, Opt-in, Schlüssel, Rate-Limits je Person (6/min) und Workspace (200/Tag, Schutz vor versehentlichen Kosten), Zod-Prüfung; Antwort als **NDJSON-Stream** (erster Streaming-Endpunkt). Logs nur mit Fehlercode und Dauer
- **Verbrauch:** `ai_usage` je Workspace und Monat (Aktionen und Tokens), angezeigt im Panel und in den Einstellungen. Ein Credit-Limit je Plan gibt es nicht – ob das mit eigenem Schlüssel noch nötig ist, entscheidet Sprint 8 (KONZEPT §8)
- Migration `0005_ai` (rein additiv): Spalten am Workspace (`ai_enabled`, `ai_key_encrypted`, `ai_key_hint`, Opt-in-Nachweis), Tabelle `ai_usage`. Keine neuen Umgebungsvariablen außer `AI_FAKE` für Tests
- Tests: KI-Paket (Schema, Claude gegen nachgebauten SDK-Client inkl. Ablehnung, abgeschnittener Antwort und abgelehntem Schlüssel, Schlüsselprüfung, Clustern mit erfundenen IDs, Prompt-Material), Verschlüsselung (Manipulation, falsches Secret), DB (Schlüssel nie im Klartext in den Einstellungen, Opt-in, Zählen, Mandantentrennung), Beschreibung → Formen für alle Arten, Clustern in der Engine; E2E für das Done-Kriterium mit Test-Anbieter

**Neue Abhängigkeit:** `@anthropic-ai/sdk` 0.133.0 – offizielles SDK der Claude API (Streaming, typisierte Fehler, Retries). Nur serverseitig im Paket `@wytboard/ai`, nicht im Browser-Bundle.

**Nicht geprüft:** ein Lauf mit dem echten Claude-Modell – lokal war kein Schlüssel vorhanden. Nachholen live (Schlüssel im Workspace eintragen) oder lokal mit `ANTHROPIC_API_KEY=… pnpm --filter @wytboard/ai smoke`.

## Sprint 5b – Kommentare, Export, Versionen (2026-10-13)

Damit ist Sprint 5 komplett.

- **Plan-Limits bis Sprint 8 aus** (Entscheidung Len): `PLAN_LIMITS_ENFORCED = false` in `limits.ts`. Bis zum Billing haben alle Pläne PDF-Export und Versionen (wie „business“, 365 Tage); Board-Grenzen gelten weiter. Aufrufer prüfen trotzdem über `limitsFor`, Sprint 8 legt nur den Schalter um
- **Kommentare:** Taste **C** oder „+ Kommentar“ in der Seitenleiste „Kommentare“, dann Klick aufs Board. Auf einer Form hängt der Pin oben rechts an der Form und wandert mit; sonst an der Stelle. Threads mit Antworten, Bearbeiten (eigene), Löschen (eigene, Owner alle), Auflösen und Wieder öffnen. Seitenleiste mit „Offen/Aufgelöst“, Klick springt hin. Live bei allen: Der Sitzungskanal meldet nur „Kommentare geändert“, Inhalte kommen über die API. Rechte: lesen alle mit Zugang, schreiben ab „Kommentieren“ – auch Gäste mit Kommentieren-Link (Name steht dann beim Kommentar, Hinweis im Gast-Dialog ergänzt)
- **@-Erwähnungen:** „@“ öffnet eine Liste der Mitglieder (nur Namen, nie E-Mail-Adressen; Gäste sehen keine Liste). Der Server prüft, ob die Erwähnten das Board sehen dürfen, und schickt eine Mail mit Auszug und Link, der den Thread öffnet (`/b/<id>?comment=<id>`). Beim Bearbeiten bekommen nur neu Erwähnte eine Mail. Protokoll nur mit Anzahlen
- **Export** (Kopfzeile „Exportieren“): PNG (ganzes Board, Auswahl oder Frame; 1×/2×/3×), SVG (Vektoren, Text als Text, Bilder eingebettet), PDF (ein Frame pro Seite in der Reihenfolge der Frame-Liste, Inhaltsverzeichnis mit Frame-Namen; ohne Frames eine Seite), JSON-Backup (Formen + Bilder als Data-URL). Alles im Browser, **ohne neue Abhängigkeit**: SVG über einen Canvas-kompatiblen Kontext, in den der vorhandene Renderer zeichnet; PDF mit eigenem schlanken Writer (JPEG-Seiten)
- **Backup einfügen:** „Importieren“ hat den Reiter „JSON-Backup“. Formen kommen mit neuen IDs zusätzlich aufs Board (ein Undo-Schritt), Bilder werden neu hochgeladen; Datei wird mit `shapeSchema` geprüft, nur erlaubte Bildtypen
- **Versionen** (Seitenleiste „Versionen“, nur Mitglieder): stündlich automatisch beim Speichern (Sync und HTTP, in derselben Transaktion), „Version speichern“ mit Namen, Vorschau. **Wiederherstellen** (ab Bearbeiten, gesperrt nur Owner): sichert erst den Live-Stand als „Vor dem Wiederherstellen“, ersetzt dann den Inhalt in einem Schritt über den normalen Sync – alle sehen es sofort, Undo nimmt es zurück, Hinweis bei allen. Aufbewahrung nach Plan, höchstens 500 je Board
- **Migration 0004:** Tabellen `comment` und `board_version` (beide mit Mandanten-Fremdschlüssel wie `asset`)
- **Grenzen** in `limits.ts`: Kommentare (Länge 5000, 2000 je Board, 20 Erwähnungen, 30/Minute), Versionen (Intervall 1 h, 500 je Board, Name 120), Export (64 MP, 200 PDF-Seiten, Backup 70 MB)
- **Bewusst offen:** Text im PDF ist nicht auswählbar (Seiten sind Bilder); Exporte nutzen das aktuelle Farbschema (im Dunkelmodus dunkel)
- Tests: DB (Kommentare, Mandantentrennung, stündliche Versionen; 4), Sync (Kommentar-/Wiederherstellen-Hinweis je Rolle), PDF-Writer (Struktur, xref-Offsets, Seitengröße), SVG-Kontext, Backup-Format, Erwähnungen, Wiederherstellen inkl. Undo; E2E Kommentare (Mail an Mitglied, Gast antwortet live, Ansehen-Gast abgewiesen) und Done-Kriterium Sprint 5 (Timer, PNG/SVG/PDF/JSON, Backup-Import, Version wiederherstellen live)

Neue Abhängigkeiten: keine. Neue Umgebungsvariablen: keine.

Messlatte: 2.000 Formen bei 60 fps im Median (Frame p95 16,8 ms, Rendern Median 6,5 ms). Alle 24 E2E-Tests grün (`--workers=1`).

## Sprint 5a – Workshop-Funktionen (2026-10-13)

Sprint 5 ist geteilt: 5a jetzt, 5b (Kommentare, Export, Versionen) folgt.

- **Sitzungskanal:** Neuer Nachrichtentyp im Sync-Server neben Dokument und Präsenz. Der Browser schickt Befehle, der Server prüft Schema (Zod, auch im Client), Rolle und Limits, hält den Workshop-Zustand je Board und verteilt ihn. Rechte: Sperren nur Owner, Moderieren (Timer, Voting, „Alle zu mir“, Präsentieren) ab Bearbeiten, Abstimmen und Reagieren alle – auch Gäste mit Ansehen-Link
- **Board sperren** (Workshop-Menü, nur Owner): Danach ändert nur noch der Owner. Der Sync-Server verwirft Änderungen aller anderen, das HTTP-Speichern und Bild-Uploads lehnen ab. Die Sperre steht in der Datenbank (`board.locked`, Migration 0003) und gilt nach Neuladen und Neustart weiter. Hinweis „Board gesperrt“ oben und statt „Nur ansehen“
- **Alle zu mir holen:** Alle anderen springen auf die eigene Sicht (laufendes Folgen endet), Hinweis „… hat alle zu sich geholt“
- **Timer:** 1/3/5/10 Minuten oder eigene Dauer, Pausieren, Fortsetzen, +1 Min., Beenden. Countdown oben in der Mitte bei allen, gerechnet mit Serverzeit (falsch gehende Uhren stören nicht), kurzer Ton am Ende (abschaltbar, lokal gemerkt)
- **Voting:** Punkte je Person (1–20), optional nur die ausgewählten Formen und eine Laufzeit. Im Voting vergibt ein Klick auf Sticky, Form, Text oder Bild einen Punkt, Alt+Klick nimmt ihn zurück; „Abstimmen pausieren“ schaltet zurück zum Bearbeiten. Anonym: Während des Votings sieht jede Person nur die eigenen Punkte (Zahl an der Form), nach „Beenden“ alle die Summen und eine Rangliste (Klick springt zur Form). Der Server prüft Limit, Form und Auswahl
- **Reaktionen:** Leiste unten mit sechs Emojis; sie steigen bei allen auf. Feste Auswahl, höchstens 5 pro Sekunde
- **Präsentationsmodus:** „Präsentieren“ in der Frame-Liste. Vollbild, Frames als Folien, Umgebung abgedunkelt, Pfeiltasten/Leertaste blättern, Esc beendet. Andere sehen „… präsentiert“ und können per „Mitschauen“ folgen (Folie ebenfalls hervorgehoben)
- **Frame-Reihenfolge:** In der Frame-Liste per Ziehen oder Alt+↑/↓ umsortieren. Neues optionales Feld `order` am Frame (alte Boards bleiben gültig); neue Frames ohne Reihenfolge folgen in Lesereihenfolge
- **Engine:** `setBadges` (Zahlen an Formen), `setPicker` (Klick meldet eine Form statt sie auszuwählen), `setSpotlight` (Abdunkeln), `zoomToShape` ohne Auswahl. Die Engine kennt weder Voting noch Präsentation (Regel 4)
- **Grenzen** in `limits.ts`: `timerMaxMs` (60 min), `voteMaxPerPerson` (20), `voteMaxScopeShapes`, `reactionsPerSecond` (5), `sessionCommandMaxBytes`
- **Bewusst offen:** Voting-Ergebnisse und Timer liegen nur im Speicher des Sync-Servers; ein Neustart setzt sie zurück (Backlog). Die Sperre ist dauerhaft
- Tests: Sitzungskanal im Sync-Server (8: Rollen je Befehl, Punktelimit und Anonymität, Auswahl und Laufzeit, Rate-Limit, Sperre inkl. Neustart, Präsentation endet beim Trennen), Schemas und Rechte (4), Frame-Reihenfolge (2); E2E Done-Kriterium mit Owner, Bearbeiten- und Ansehen-Gast

Neue Abhängigkeiten: keine. Neue Umgebungsvariablen: keine.

Messlatte: 2.000 Formen bei 60 fps im Median (Frame p95 16,7 ms, Rendern Median 6,4 ms). Alle 22 E2E-Tests grün (`--workers=1`).

## Sprint 4b – Mindmap, Kanban, Mermaid-Import (2026-10-12)

Damit ist Sprint 4 komplett.

- **Pfeile:** Beschriftung mittig auf der Linie (Doppelklick auf den Pfeil oder Knopf in der Kontextleiste), gestrichelt, Linienart „Kurve“ (weiche Bezier-Kurve, verlässt feste Anker auf ihrer Seite). Alles optionale Felder – alte Boards bleiben gültig
- **Raute** als neue Form (Werkzeug **D**) für Entscheidungen in Flussdiagrammen
- **Mindmap** (Werkzeug **M**): Klick legt die Wurzel an; **Tab** = Ast, **Enter** = Geschwister, **Shift+Enter** = Zeilenumbruch – beim Schreiben und am ausgewählten Knoten, dazu „+“-Griffe. Auto-Layout: Wurzel bleibt stehen, Hauptäste abwechselnd rechts/links, jeder Hauptast in eigener Farbe, Knotengröße folgt dem Text. Äste sind keine eigenen Formen, der Renderer zeichnet sie als Kurven. Wurzel verschieben nimmt den Baum mit, verschobene Äste springen ins Layout zurück, Löschen nimmt den Teilbaum mit, leer verlassene neue Knoten verschwinden
- **Kanban** (Werkzeug **K**): Board mit „To Do / In Arbeit / Erledigt“, „+ Karte“ unter jeder Spalte, Tab in einer Karte = nächste Karte darunter, Karte in eine andere Spalte ziehen (Lücken schließen sich), Sticky hineinziehen = Karte, herausziehen = wieder Sticky. Spalten: „+ Spalte“ in der Kontextleiste und am Board, „×“ je Spalte (Karten wandern in die Nachbarspalte), Doppelklick auf den Kopf benennt um. Karten mit einheitlicher Schrift
- **Abweichung vom Plan:** Kanban ist kein eigener Formtyp, sondern ein Frame mit Spalten (`kanban`), Karten sind Stickies mit `column`. So funktionieren Verschieben, Löschen, Kopieren, Zugehörigkeit und Frame-Liste ohne Sonderwege
- **Mermaid-Import** (neues Paket `packages/mermaid`, eigener Parser, keine neue Abhängigkeit): Knopf „Importieren“ in der Kopfzeile oder Mermaid-Text einfach mit Strg+V auf das Board einfügen. Flowchart/Graph mit Richtung (TD/BT/LR/RL), Knotenformen (Rechteck, Ellipse, Raute), Kanten mit Beschriftung, gestrichelt und dick, Ketten, `&`, Subgraphen als Frames; Sequenzdiagramme mit Teilnehmern/Akteuren, Nachrichten (durchgezogen/gestrichelt), Notizen und Blöcken (`loop`, `alt`/`else`, `opt` …) als Frames. Ebenen-Layout (vereinfachtes Sugiyama). Styles, Klassen und Klicks werden übergangen (Hinweis), Fehler mit Zeilennummer. Grenzen in `limits.ts`
- **Vorlagen** Kanban, Mindmap und Flussdiagramm nutzen die echten Objekte (Raute, beschriftete Pfeile)
- Tests: Kurven, Beschriftung, Raute und Schema (10), Mindmap-Layout und -Befehle (11), Kanban-Layout und -Befehle (8), Mermaid-Parser, Layout und Formen (13), Vorlagen (3); E2E für Mindmap, Kanban, Mermaid (Fehler, Strg+V-Sequenzdiagramm) und das Done-Kriterium (Retro ausfüllen, Mindmap, Flowchart per Import – live beim Gast mit Ansehen-Link, der keinen Import-Knopf hat)

Neue Abhängigkeiten: keine (nur das interne Workspace-Paket `@wytboard/mermaid`).

Messlatte: 2.000 Formen bei 60 fps im Median (Frame p95 16,8 ms, Rendern Median 5,4 ms).

Hinweis lokal: Die volle E2E-Suite mit mehreren Workern lief auf dem Mac teils in Zeitüberschreitungen (auch Sprint-1-Tests); nacheinander (`--workers=1`) sind alle 21 Tests grün.

## Sprint 4a – Sticky-Komfort, Frame-Liste, Vorlagen (2026-10-12)

Sprint 4 ist auf Wunsch geteilt: 4a jetzt, 4b (Mindmap, Kanban, Mermaid-Import) folgt.

- **Nachbar-Stickys:** Am ausgewählten Sticky sitzen vier „+“-Griffe; ein Klick legt daneben ein Sticky in gleicher Farbe und Größe an und öffnet es zum Schreiben. **Tab** (beim Schreiben oder bei ausgewähltem Sticky) legt eines rechts an, **Shift+Tab** eines darunter. Belegte Plätze werden übersprungen, das neue Sticky landet im selben Frame und bleibt im Bild
- **Doppelklick** auf eine freie Stelle (auch in einem Frame) legt ein Sticky an
- **Autor auf Stickies:** Im Dokument steht nur die ID der Person, den Namen löst die Web-App auf (Mitglieder aus dem Workspace, Gäste aus der Präsenz, sonst „Gast“ bzw. „Ehemaliges Mitglied“). Schalter „Autor anzeigen“ in der Kontextleiste
- Stickies haben keinen Drehgriff mehr (dort sitzt der obere „+“-Griff); gedreht werden sie weiter in einer Gruppe
- **Sticky-Schrift:** lieber kleiner als ein Wort mitten im Wort trennen („Pairing“ statt „Pairin-g“)
- **Frame-Liste:** Knopf „Frames“ in der Kopfzeile, Liste in Lesereihenfolge mit Anzahl der Inhalte, Klick springt zum Frame, Doppelklick benennt um; aktualisiert sich live
- **20 Startvorlagen** im neuen Paket `packages/templates` (framework-frei, kleiner Baukasten aus Frames, Stickies, Texten, Formen und Pfeilen): Brainstorming, Retro, Kanban, Mindmap, Flussdiagramm, SWOT, User Journey, Customer Journey Map, Lean Canvas, Business Model Canvas, Roadmap, Organigramm, Wireframe-Kit, Empathy Map, Eisenhower, Moodboard, Workshop-Agenda, OKR, Persona, Kampagnenplan. Kanban und Mindmap bekommen in 4b echte Objekte
- **Vorlagen-Picker** bei „+ Neues Board“: leeres Board, Galerie mit Kategorien und Suche, Vorschaubilder zeichnet die Engine im Browser (Farben aus den Design-Tokens, hell/dunkel); ohne JavaScript bleibt es ein einfaches Formular
- **Eigene Vorlagen:** „Als Vorlage speichern“ auf der Board-Seite (Workspace-Mitglieder) kopiert den aktuellen Stand samt Bildern und Vorschaubild in ein `isTemplate`-Board. Eigene Vorlagen erscheinen nur im Picker (verwenden, löschen), zählen nicht zum Board-Limit (max. 100 je Workspace) und lassen sich nicht direkt öffnen
- Neue Boards aus Vorlagen entstehen serverseitig: Board, Stand und kopierte Bilder in **einer** Transaktion (`createBoard` mit `content`)
- **Entscheidung (Len):** Alle Vorlagen sind in allen Plänen frei – `allTemplates` ist aus `limits.ts` entfernt, KONZEPT §3 angepasst
- **Fehler behoben:** Der Name aus dem Onboarding landete erst nach bis zu 5 Minuten in der Sitzung (Cookie-Cache) – Kopfzeile, Präsenz und Autor zeigten so lange den aus der E-Mail erzeugten Namen. Das Onboarding ändert den Namen jetzt über Better Auth
- Tests: 8 neue Engine-Tests (Nachbar-Sticky, Frame-Reihenfolge, Sticky-Schrift), 22 Vorlagen-Tests (jede Vorlage gültig nach Zod, Frames und Pfeile verweisen nur auf eigene Formen, Einfügen ins Board), Autor-Auflösung und Server-Inhalte (alle Vorlagen ladbar, Bild-IDs beim Kopieren), 4 neue DB-Tests (Anlegen mit Inhalt atomar und mit Limit, Vorlagen außerhalb von Dashboard und Limit, Löschen nur eigener Vorlagen), E2E für das Done-Kriterium, eigene Vorlagen und Gäste

Neue Abhängigkeiten: keine (nur das interne Workspace-Paket `@wytboard/templates`).

Messlatte: unverändert 60 fps im Median (Benchmark im E2E-Lauf grün).

## Sprint 3 – Echtzeit-Multiplayer (2026-10-12)

- **Sync-Server** (`apps/sync`): ein Raum pro Board mit `Y.Doc` und Awareness, Yjs-Sync-Protokoll (`y-protocols`); lädt beim ersten Connect aus `board_document`, speichert gedrosselt alle 5 s, beim Schließen des Raums und beim Herunterfahren (zusammengeführt mit dem gespeicherten Stand). Der `/echo`-Spike ist entfernt
- **Sync-Ticket** `GET /api/boards/:id/ticket`: HMAC-SHA256, 60 s gültig, mit Board, Workspace, Rolle und Name (`SYNC_SECRET`, eigene kleine Umsetzung statt JWT-Bibliothek). Der Server prüft es beim Connect und bricht mit 4401 (Ticket) bzw. 4403 (keine Rechte) ab; Zugriff wird jede Minute erneut geprüft – widerrufene Links und gelöschte Boards fliegen raus
- **Rechte serverseitig:** Updates von Viewern und Kommentierenden verwirft der Server, Cursor dürfen sie senden; Nachrichtengröße und Verbindungen pro Board sind begrenzt (`limits.ts`)
- **Client:** eigener schlanker Provider – holt vor jedem Verbinden ein frisches Ticket, verbindet mit Backoff neu (0,5–15 s), reicht offline gemachte Änderungen nach. Ohne Verbindung speichert weiter das HTTP-Speichern aus 2b. Status in der Topbar: Live / Verbindet … / Offline
- **Präsenz:** Live-Cursor mit Namensschild, Auswahl anderer als farbiger Rahmen, Avatare in der Topbar, Klick auf einen Avatar = folgen (Esc oder eigene Bewegung beendet). 8 Präsenz-Farben als Design-Tokens, stabil aus der Nutzer-ID. Die Engine kennt den Sync nicht (ADR-001): Präsenz kommt von außen herein
- **Board-Rollen:** effektive Rolle aus Workspace-Rolle (Owner/Admin → Owner, Member → Bearbeiten, Gast → Ansehen), ein Eintrag in `board_member` überschreibt sie. „Kommentieren“ heißt bis Sprint 5 Ansehen
- **Teilen-Dialog:** Personen mit Rolle (ändern nur durch Board-Owner), Share-Links mit Rolle Ansehen/Kommentieren/Bearbeiten erstellen, kopieren und widerrufen. In der Datenbank steht nur der SHA-256-Hash des Tokens
- **Gäste ohne Account** über `/s/<token>`: Anzeigename wird nur im Browser gespeichert (DSGVO), Bilder und Board-Stand über ein httpOnly-Cookie; Gäste laden nichts hoch und speichern keine Vorschaubilder
- **Entscheidung (Len):** Share-Links mit allen Rollen in allen Plänen (`guests: true` überall, KONZEPT §3). Passwort und Ablaufdatum bleiben Team-Funktion
- Tests: Ticket (signieren, abgelaufen, manipuliert), effektive Rolle, 8 Sync-Server-Tests mit echten WebSockets (zwei Clients, Viewer-Updates verworfen, falsche Tickets, Speichern, Rechte-Recheck), Präsenz in der Engine, 5 neue DB-Tests (Share-Links, Board-Rollen, Mandantentrennung), E2E für das Done-Kriterium (Owner + Bearbeiten-Gast + Ansehen-Gast, manipuliertes Update abgewiesen, Neuverbinden, Stand nach Neuladen) und für widerrufene/manipulierte Links und Board-Rolle „Ansehen“

Lasttest (`pnpm --filter @wytboard/sync load-test`, 25 simulierte Nutzer, 15 s, Cursor mit 20 Hz, laufende Änderungen, lokal):
370 von 370 Änderungen kamen bei allen an, Latenz Median 1 ms, p95 5 ms, max 23 ms; ~500 Cursor-Updates/s; Heap +20 MB. Netzlatenz zum mittwald-Ingress kommt im Betrieb dazu.

Messlatte: weiter 60 fps im Median, Render-Zeit Median ~7 ms, p95 ~11–12 ms (keine Verschlechterung durch Präsenz).

Neue Abhängigkeiten:
- `yjs`, `y-protocols`, `lib0` (apps/sync) – Yjs-Dokument, Sync- und Awareness-Protokoll laut ADR-001; `lib0` ist die Kodierung von Yjs und ohnehin enthalten
- `@wytboard/db` (apps/sync) – gleiche Abfragen mit `workspaceId` wie die Web-App
- `y-protocols`, `lib0` (apps/web) – Client-Seite des Protokolls (~5 kB gzip), statt `y-websocket`, damit vor jedem Neuverbinden ein frisches Ticket geholt werden kann

Betrieb:
- Neue Env `SYNC_SECRET` – **gleicher Wert** in web und sync (mind. 32 Zeichen), siehe `.env.example` und DEPLOYMENT.md
- sync braucht jetzt `DATABASE_URL`; `NEXT_PUBLIC_SYNC_URL` wird zur Laufzeit gelesen (Image-Standard `wss://sync.wytboard.com`)
- Migration `0002_share_link` läuft beim Start des web-Containers

Offen:
- Messlatte im echten Browser bestätigen (Len)
- Volume `assets` auf mittwald: Schreibrechte prüfen (DEPLOYMENT.md)
- `SYNC_SECRET` in `deploy/.env` setzen und beide Container neu ausrollen

## Sprint 2b – Canvas-Engine: Inhalte & Persistenz (2026-10-12)

- Formschema als discriminated union mit Zod: Rechteck, Ellipse, Sticky, Text, Konnektor, Freihand, Frame, Bild; die Linie aus 2a ist jetzt ein Konnektor
- **Text:** eigener Zeilenumbruch, Bearbeiten im Text-Overlay (Doppelklick; Esc oder Klick daneben beendet), Schrift Inter über das Theme; leere neue Textfelder verschwinden wieder
- **Sticky Notes:** 6 Farben, quadratisch, Schrift wird automatisch so groß wie möglich (Binärsuche)
- **Textfelder:** Breite folgt dem Inhalt, bis man sie zieht; Ecken skalieren die Schrift
- **Pfeile/Linien:** docken an Formen an (Kantenmitten oder „schwebend“ am Rand), wandern beim Verschieben mit, lösen sich beim Löschen der Zielform; Pfeilspitzen an/aus
- **Freihand** mit perfect-freehand (Stiftdruck, sonst simuliert), **Radierer** löscht ganze Striche
- **Frames:** liegen unter allem, nehmen enthaltene Formen auf und beim Verschieben mit, Löschen samt Inhalt (rückgängig machbar), Titel umbenennbar
- **Bilder:** Hochladen per Knopf, Einfügen oder Drag & Drop; Typ wird an den Bytes erkannt (PNG, JPEG, GIF, WebP – kein SVG), Ablage unter `ASSETS_DIR/<workspace>/<board>/`, Auslieferung nur an Mitglieder mit `nosniff` und Sandbox-CSP
- **Speichern:** Stand als Yjs-Update in `board_document`; der Client schickt nur Änderungen seit dem letzten Speichern (1 s nach der letzten Änderung, beim Verlassen per keepalive), der Server führt sie zusammen – zwei offene Tabs verlieren nichts; Status in der Topbar mit „Erneut versuchen“
- **Vorschaubild** (WebP) beim Verlassen und höchstens alle 30 s, im Dashboard statt der Farbfläche
- **Topbar:** Titel direkt umbenennen, Speicherstatus, eigener Avatar als Präsenz-Platzhalter, „Teilen“ mit Hinweis auf Sprint 3
- **Kontextleiste** über der Auswahl: Farben für Stickies und Formen, Pfeilspitzen, Löschen
- **Tastenkürzel** wie Miro: V, H, N, T, S, R, O, L, P, E, F
- Gäste sehen nur (Server antwortet 403 beim Speichern und Hochladen); endgültiges Löschen eines Boards entfernt auch seine Dateien
- Tests: 70 Engine-Tests (u. a. Textumbruch, Konnektoren, Frames, Formschema), 7 neue DB-Tests (Zusammenführen, parallele Speicherungen, Mandantentrennung), Dateisignatur und Pfadschutz, E2E für das Done-Kriterium und für Rechte (Gast 403, ohne Anmeldung 401, Fremde 404)

Neue Abhängigkeiten:
- `perfect-freehand` (packages/canvas) – natürliche Freihand-Striche, in ADR-001 vorgesehen, ~3 kB
- `yjs` (apps/web) – nur serverseitig zum Zusammenführen gespeicherter Stände; im Client-Bundle über die Engine ohnehin enthalten. Im Server als externes Paket geladen (eine Instanz)

Messlatte: Der Benchmark enthält jetzt auch Stickies mit Text und Pfeile – headless weiter 60 fps im Median, Render-Zeit Median ~6 ms, p95 ~11 ms. Die Freigabe im echten Browser (Len) steht weiter aus.

Betrieb:
- Neue Env `ASSETS_DIR` (Image: `/data/assets`, lokal z. B. `./.data/assets`), siehe `.env.example` und DEPLOYMENT.md
- Migration `0001_board_document_asset` läuft beim Start des web-Containers

Offen:
- Messlatte im echten Browser bestätigen (Len)
- Volume `assets` auf mittwald: Schreibrechte für den Nutzer `node` prüfen (DEPLOYMENT.md)

## Sprint 2a – Canvas-Engine: Kern (2026-10-12)

- Neues Paket `packages/canvas`, framework-frei (ADR-001): `Board` (Daten, Auswahl, Befehle, ohne DOM) und `Editor` (Kamera, Renderer, Eingabe für ein `<canvas>`)
- Datenmodell: eine Y.Map je Form im Y.Doc (`shapes`), flache Records mit Zod-Schema; fremde Änderungen werden geprüft, ungültige Formen ignoriert – Sprint 3 kann den Sync ohne Umbau anschließen
- Ebenen über Fractional Indexing (eigene Umsetzung, ~150 Zeilen statt Dependency), Gleichstand per ID
- Rendering mit Canvas2D: HiDPI, Punktraster, Culling über rbush, Neuzeichnen nur bei Änderung (ein `requestAnimationFrame`), vereinfachte Darstellung sehr kleiner Formen
- Kamera: Zoom 10–800 % um den Zeiger, Trackpad (Pinch = Zoom, Scrollen = Verschieben), Mausrad zoomt, Touch-Pinch, Leertaste/Mitteltaste/Hand zum Verschieben
- Werkzeuge: Auswahl (V), Hand (H), Rechteck (R), Ellipse (O), Linie (L); Klick ohne Ziehen legt 100 × 100 an, Shift = Quadrat bzw. 45°
- Auswahl per Klick, Shift-Klick und Rahmen; Verschieben (Shift = Achse, Alt = ohne Einrasten), Skalieren über 8 Griffe (Shift = Seitenverhältnis, auch gedreht), Drehen (Shift = 15°), Linien-Endpunkte ziehen
- Einrasten an Kanten und Mitten sichtbarer Formen mit Hilfslinien, optional am Raster (Schalter in der Toolbar)
- Undo/Redo über `Y.UndoManager` (nur lokale Änderungen, eine Geste = ein Schritt, Auswahl wird wiederhergestellt); Kopieren/Ausschneiden/Einfügen über die System-Zwischenablage, Duplizieren (Strg+D), Löschen, Ebenen (Strg+[ / ], Bild↑/↓), Pfeiltasten (Shift = 10 px)
- Board-Seite `/b/[id]` mit Vollbild-Canvas, Werkzeugleiste, Verlauf und Zoom; Farben ausschließlich aus Design-Tokens (`--color-canvas-*`), Dunkelmodus folgt dem System
- Workspace-Gäste sehen Boards nur lesend (bis Sprint 3 Board-Rollen bringt)
- Das Board lebt in diesem Sprint nur im Browser: nach dem Neuladen ist es leer (Persistenz in 2b)
- Tests: 44 Unit-Tests (Geometrie, Kamera, Index, Einrasten, Transformationen, Befehle, Undo, Zwischenablage, Ebenen, Zod-Prüfung), E2E für Zeichnen/Auswählen/Transformieren/Undo und Ebenen/Zwischenablage, Messlatten-Bericht

Neue Abhängigkeiten (in `packages/canvas`):
- `yjs` – CRDT-Datenmodell laut ADR-001, wird ab Sprint 3 für den Sync ohnehin gebraucht (~30 kB gzip)
- `rbush` (+ `@types/rbush`) – räumlicher Index für Culling und Treffer, laut ADR-001 (~6 kB)
- `@wytboard/shared` und `zod` – Limit für die Zwischenablage aus `limits.ts`, Formschema

Messlatte (ADR-001): Playwright erzeugt 2.000 gemischte Formen (`?bench=2000`), zoomt und verschiebt 3 s lang.
Headless-Chromium im Container: **60 fps Median**, Frame p95 16,8 ms, Render-Zeit Median 4–5 ms, p95 7–10 ms.
Freigabe auf einem Mittelklasse-Desktop (Len):
1. `pnpm build`, dann `pnpm --filter @wytboard/web start` mit `E2E=1` oder `pnpm dev` (Benchmark ist im Live-Betrieb gesperrt)
2. Board öffnen, `?bench=2000` an die URL hängen
3. DevTools → Performance → Aufnahme starten, 5 s zoomen und verschieben, Aufnahme stoppen; Frames sollten durchgehend grün sein (≈ 16,7 ms)

Offen:
- Messlatte im echten Browser bestätigen (Len) – sonst Entscheidung Plan B
- Farbwahl und Strichstärke in der UI (das Modell kann es schon) → 2b/4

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
