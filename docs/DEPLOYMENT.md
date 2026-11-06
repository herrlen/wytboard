# Deployment auf mittwald

Ziel von Sprint 0: `https://app.wytboard.com/health` und `wss://sync.wytboard.com/echo` antworten.
Ausgerollt werden die Images, die GitHub Actions bei jedem Push auf `main` baut:

| Image | Port | Domains |
| --- | --- | --- |
| `ghcr.io/herrlen/wytboard-web` | 3000 | `wytboard.com`, `app.wytboard.com` |
| `ghcr.io/herrlen/wytboard-sync` | 3001 | `sync.wytboard.com` |
| `postgres:16-alpine` | 5432 (intern) | – |
| `redis:7-alpine` | 6379 (intern) | – |

Tags: `latest` (Stand von `main`) und `sha-<kurz>` (fester Stand für Rollbacks).

**Live seit 2026-10-11.** Projekt `wytboard` (`p-af2zj7`), Stack `wytboard`
(`6ef59231-3398-402d-a2aa-bfc60d33e754`). Container: `web` `c-xu5rmk`, `sync` `c-p52mqe`,
`db` `c-s2rv2k`, `redis` `c-zi6uq4`. Mit „prüfen“ markierte Stellen sind noch nicht bestätigt.

---

## 1. Voraussetzungen

- mittwald-Projekt auf einem Server mit Container-Hosting
- Domains `wytboard.com` und `wytboard.de` im mittwald-Konto, DNS zeigt auf mittwald
- Erster CI-Lauf auf `main` war grün, die Images liegen unter github.com/herrlen?tab=packages
- Lokal: `mw` CLI (`mw login token`), Projekt als Kontext: `mw context set --project-id=<p-…>`

## 2. Zugang zur GHCR-Registry

Die Pakete sind privat. mittwald braucht einen Token, der nur lesen darf.

mittwald-Projekt: `wytboard` (`p-af2zj7`). Dort gibt es schon einen Registry-Eintrag „GitHub“
für `ghcr.io` (`68af4543-11bb-4a3d-8294-4640c24f70b2`), aber ohne Zugangsdaten. Er braucht nur
Benutzer und Token.

1. Token anlegen (classic, Scope `read:packages` ist vorausgefüllt):
   https://github.com/settings/tokens/new?scopes=read:packages&description=mittwald%20wytboard%20GHCR
   Ablaufdatum setzen und den Token im Passwortmanager ablegen. Fine-grained Tokens funktionieren
   für GHCR nicht.
2. Zugangsdaten eintragen, ohne dass der Token in der Shell-History landet:
   ```bash
   read -rs GHCR_TOKEN   # Token einfügen, Enter
   mw registry update 68af4543-11bb-4a3d-8294-4640c24f70b2 --username herrlen --password "$GHCR_TOKEN"
   unset GHCR_TOKEN
   mw registry list -p p-af2zj7   # erwartet: herrlen (valid)
   ```
   Alternativ im mStudio: Projekt `wytboard` → Container → Registries → „GitHub“ bearbeiten.

Pakete auf GitHub: https://github.com/users/herrlen/packages/container/package/wytboard-web und
https://github.com/users/herrlen/packages/container/package/wytboard-sync

## 3. Container-Stack anlegen

Ein neues Projekt hat noch **keinen Stack**. `mw stack deploy` und `mw container run` antworten
dann mit `403 access denied; verdict: abstain`. Deshalb zuerst im mStudio unter Projekt →
Container → Stacks → „Anlegen“ einen leeren Stack anlegen (ohne Vorlage), danach
`mw stack list -p p-af2zj7` für die ID.

### Variante A: per CLI aus der Compose-Datei (empfohlen)

1. `deploy/.env` anlegen (nicht einchecken, steht in `.gitignore`):
   ```bash
   POSTGRES_PASSWORD=<openssl rand -base64 24>
   AUTH_SECRET=<openssl rand -base64 32>
   SYNC_SECRET=<openssl rand -base64 32>
   # Feldverschlüsselung (SECURITY.md): k1:<openssl rand -base64 32>; Sicherung im Passwortmanager
   ENCRYPTION_KEYS=k1:<openssl rand -base64 32>
   SMTP_HOST=mail.agenturserver.de
   SMTP_PORT=465
   SMTP_USER=no-reply@wytboard.com
   SMTP_PASSWORD=<Passwort des Postfachs>
   GOOGLE_CLIENT_ID=
   GOOGLE_CLIENT_SECRET=
   # Betreiber-Zugang app.wytboard.com/admin (ADR-003), kommagetrennt; leer = /admin für alle 404
   SUPERADMIN_EMAILS=
   # Test-Konten mit Freemail-Adresse (ADR-007), kommagetrennt, ohne Admin-Rechte; leer = keine
   TESTER_EMAILS=
   # Livegang (Sprint 7b): wytboard.com in Suchmaschinen; leer = noindex
   SITE_INDEXABLE=true
   # Reichweitenmessung (ADR-006, §10); ohne alle drei aus, MATOMO_TOKEN=" " schaltet aus
   MATOMO_URL=https://analytics.klatxt.de
   MATOMO_SITE_ID=6
   MATOMO_TOKEN=<Token des Matomo-Benutzers mit Schreibrecht nur auf Site 6>
   ```
   Das Postfach `no-reply@wytboard.com` gibt es seit 11.10. (`mw mail address list -p p-af2zj7`).
   Migrationen laufen beim Start des web-Containers automatisch (`Migrationen angewendet` im Log).
2. Stack ausrollen:
   ```bash
   mw stack deploy -s 6ef59231-3398-402d-a2aa-bfc60d33e754 -c deploy/compose.mittwald.yml --env-file deploy/.env
   mw stack ps -s 6ef59231-3398-402d-a2aa-bfc60d33e754
   ```
   Bestätigt: Die benannten Volumes werden angelegt (`mw volume list`), alle vier Dienste laufen
   nach etwa einer Minute. Die `${…}`-Variablen aus der Env-Datei kommen in den Containern an,
   und `web` erreicht `db:5432` und `redis:6379` über den Namen.

   Befehle im Container brauchen einen SSH-Schlüssel, der im mittwald-Konto hinterlegt ist:
   `MITTWALD_SSH_IDENTITY_FILE=~/.ssh/<schlüssel> mw container exec c-xu5rmk -p p-af2zj7 "<befehl>" < /dev/null`

### Variante B: im mStudio von Hand

Je Container unter Projekt → Container → „Container anlegen“:

| Container | Image | Port | Volume | Umgebungsvariablen |
| --- | --- | --- | --- | --- |
| `db` | `postgres:16-alpine` | – | `pgdata` → `/var/lib/postgresql/data` | `POSTGRES_USER=wytboard`, `POSTGRES_PASSWORD`, `POSTGRES_DB=wytboard` |
| `redis` | `redis:7-alpine` | – | `redisdata` → `/data` | Befehl `redis-server --appendonly yes` |
| `web` | `ghcr.io/herrlen/wytboard-web:latest` | 3000 | `assets` → `/data/assets` | `APP_URL=https://app.wytboard.com`, `MARKETING_URL=https://wytboard.com`, `DATABASE_URL`, `REDIS_URL=redis://redis:6379`, `AUTH_SECRET`, `SYNC_SECRET`, `NEXT_PUBLIC_SYNC_URL=wss://sync.wytboard.com` |
| `sync` | `ghcr.io/herrlen/wytboard-sync:latest` | 3001 | `assets` → `/data/assets` | `PORT=3001`, `DATABASE_URL`, `SYNC_SECRET` |

`DATABASE_URL=postgres://wytboard:<POSTGRES_PASSWORD>@db:5432/wytboard`. Die Container erreichen sich
im Stack über ihren Namen.

**Uploads (ab Sprint 2b):** Bilder und Board-Vorschaubilder liegen im Volume `assets` unter
`/data/assets` (`ASSETS_DIR`, im Image bereits gesetzt). Das Verzeichnis gehört im Image dem Nutzer
`node`; ein leeres Volume übernimmt diese Rechte. Wurde das Volume schon vorher angelegt und gehört
root, einmalig im web-Container als root `chown -R 1000:1000 /data/assets` ausführen – sonst
schlagen Uploads mit „Das Bild konnte nicht hochgeladen werden“ fehl. Das Volume gehört ins Backup
(siehe unten).

## 4. Domains und SSL

`APP_URL` muss exakt zur App-Domain passen. Daran erkennt die Web-App, ob eine Anfrage zur App
oder zur Marketing-Site gehört (`apps/web/src/proxy.ts`).

| Hostname | Ziel |
| --- | --- |
| `wytboard.com` | Container `web`, Port 3000 |
| `app.wytboard.com` | Container `web`, Port 3000 |
| `sync.wytboard.com` | Container `sync`, Port 3001 |
| `www.wytboard.com` | Weiterleitung → `https://wytboard.com` |
| `wytboard.de`, `www.wytboard.de` | Weiterleitung → `https://wytboard.com` |

mStudio: Projekt → Domains → Domain/Subdomain anlegen → Ziel „Container“ bzw. „Weiterleitung“.
SSL (Let’s Encrypt) für jeden Hostnamen aktivieren.

CLI (vollständige Container-IDs aus `mw container list -o json`). Für Hostnamen, die mittwald
beim Verbinden der Domain schon angelegt hat, `virtualhost update <id>` statt `create`:
```bash
mw domain virtualhost create --hostname wytboard.com      --path-to-container /:<web-id>:3000/tcp
mw domain virtualhost create --hostname app.wytboard.com  --path-to-container /:<web-id>:3000/tcp
mw domain virtualhost create --hostname sync.wytboard.com --path-to-container /:<sync-id>:3001/tcp
mw domain virtualhost create --hostname www.wytboard.com  --path-to-url /:https://wytboard.com
mw domain virtualhost create --hostname wytboard.de       --path-to-url /:https://wytboard.com
mw domain virtualhost create --hostname www.wytboard.de   --path-to-url /:https://wytboard.com
```

Bestätigt am 11.10.: Die Weiterleitungen antworten mit **301** und behalten Pfad und Query
(`https://wytboard.de/preise?x=1` → `https://wytboard.com/preise?x=1`). `http://` leitet mit 308
auf `https://` um.

Gut zu wissen:
- `mw domain virtualhost list` zeigt Zuordnungen zu Containern als „default“ an. Das tatsächliche
  Ziel steht in `mw domain virtualhost get <id> -o json`.
- Ein neuer Hostname braucht ein paar Minuten, bis DNS und das Let’s-Encrypt-Zertifikat stehen. In
  der Zeit liefert der Server ein selbstsigniertes Zertifikat, und der lokale Resolver kann eine
  negative Antwort zwischenspeichern (`dig sync.wytboard.com @ns01.agenturserver.de` fragt direkt).

## 5. Prüfen

```bash
curl -s https://app.wytboard.com/health   # {"status":"ok","service":"web"}
curl -s https://sync.wytboard.com/health  # {"status":"ok","service":"sync"}
curl -s https://wytboard.com/ | grep -o "bald verfügbar"
curl -s https://app.wytboard.com/ | grep -o "Anmelden"
```

**Live-Sync (ab Sprint 3):** `SYNC_SECRET` muss in web und sync **denselben Wert** haben – web
signiert damit die 60-s-Tickets, sync prüft sie. Nach dem Setzen oder Ändern beide Container neu
erstellen. Prüfen: Board öffnen, oben rechts steht „Live“; ein zweites Fenster (oder ein Share-Link)
zeigt Cursor und Änderungen sofort. Steht dort dauerhaft „Offline“, stimmt meist `SYNC_SECRET`
nicht überein (sync schließt mit 4401) oder `NEXT_PUBLIC_SYNC_URL` zeigt nicht auf
`wss://sync.wytboard.com`.

### WebSocket-Spike (Risiko aus dem Sprintplan)

Der `/echo`-Endpunkt aus dem Spike ist seit Sprint 3 entfernt; die Ergebnisse bleiben hier stehen.

Zu klären und hier festzuhalten:

1. **Upgrade:** Klappt der Handshake überhaupt (Status 101)? Falls nicht, setzt der Ingress die
   Header `Upgrade`/`Connection` nicht durch.
2. **Leerlauf-Timeout:** Verbindung offen lassen, 2–3 Minuten nichts senden, dann `hallo`. Der
   Server pingt alle 25 s; trennt der Ingress trotzdem, Zeitpunkt notieren.
3. **Lange Sitzung:** 30 Minuten offen lassen.

Ergebnis vom 2026-10-11 (Tests aus dem Netz von Len, Node-`ws`-Client):

1. **Upgrade:** klappt. Handshake mit 101, Echo in ca. 100 ms, gültiges Zertifikat.
2. **Leerlauf:** Kein festes Leerlauf-Timeout. Verbindungen ohne eigene Daten blieben 130 s und
   länger offen, die Server-Pings alle 25 s kommen beim Client an. Senden im Takt von 1 s bis 60 s
   änderte nichts, kein Echo ging verloren.
3. **Abbrüche:** Es gibt Phasen, in denen der Ingress Verbindungen mit 1006 trennt, mehrere
   Verbindungen **gleichzeitig** und unabhängig vom Verkehr. Beobachtet: um 20:18–20:23 dreimal
   (Zertifikat für `sync` war gerade neu), um 20:28:37 alle drei Testverbindungen auf einmal,
   zwischen 20:29 und 20:33 sechs Abbrüche nach 24–58 s, danach knapp 6 Minuten stabil bis zum
   Ende des Tests. Neu verbinden dauerte jeweils 60–110 ms. Die Ursache ist nicht geklärt.
   Wahrscheinlich lädt der Ingress neu, wenn sich auf dem geteilten Server Konfiguration ändert.
   Der Container lief durchgehend, ohne Neustart.

Folgerung: WebSockets über `sync.wytboard.com` sind nutzbar, der Fallback über
`app.wytboard.com/sync` ist nicht nötig. Der Client **muss** automatisch neu verbinden, und der
Server darf beim Trennen nichts verlieren (Sprint 3: Sync-Client verbindet mit neuem Ticket selbst neu,
Persistenz gedrosselt und beim Schließen). Offen: Mit einem Langzeittest über mehrere Stunden
die Häufigkeit messen und bei mittwald nachfragen, wann der Ingress WebSocket-Verbindungen
trennt.

Testskript zum Wiederholen: mit `ws` verbinden, alle 15 s senden, nach jedem Abbruch neu
verbinden und Uhrzeit sowie Dauer protokollieren.

Fallback, falls `sync.wytboard.com` keine WebSockets durchlässt: Sync unter
`app.wytboard.com/sync` als zweite Pfad-Zuordnung auf denselben Hostnamen
(`--path-to-container /sync:<sync-id>:3001/tcp`), siehe Risikoliste in `SPRINTPLAN.md`.

## 6. Neue Version ausrollen

1. Push auf `main` → CI baut und pusht `latest` und `sha-…` (ohne CI: `scripts/build-local.sh`, siehe unten)
2. Container neu erstellen, damit das neue Image gezogen wird:
   ```bash
   mw container recreate <web-id>
   mw container recreate <sync-id>
   ```
   Bestätigt am 11.10.: `recreate` zieht das neue Image **nur mit `--pull`**:
   `mw container recreate c-p52mqe -p p-af2zj7 --pull --force`. `mw stack deploy` erstellt nur
   Container neu, deren Konfiguration sich geändert hat. Welche Version läuft, zeigt `/health`
   (`version` = Git-Stand). Oder den Stack erneut
   ausrollen: `mw stack deploy -s 6ef59231-3398-402d-a2aa-bfc60d33e754 -c deploy/compose.mittwald.yml --env-file deploy/.env`. Alternativ automatisch:
   `mw stack set-update-schedule` (siehe `mw stack set-update-schedule --help`).
3. `/health` prüfen. Rollback: Image-Tag im Container auf ein älteres `sha-…` setzen.

**Ohne GitHub Actions bauen (`scripts/build-local.sh`):** Wenn CI nicht läuft (z. B. GitHub-Billing
gesperrt), baut das Skript die Images lokal mit Docker Desktop – gleiche Prüfungen wie der CI-Job
`check` (format, lint, typecheck, unit, build, Migrationen, DB-Tests; E2E mit `--e2e`), gleiche
Dockerfiles, `GIT_SHA`, Tags `sha-<kurz>` und `latest` und Plattform `linux/amd64` wie der Job
`docker`. Gebaut wird aus `git archive HEAD`, also nur Committetes. Voraussetzungen zum Pushen: auf
`main`, sauberer Stand, HEAD nach `origin/main` gepusht, `gh`-Token mit `write:packages`
(`gh auth refresh -s write:packages`); Postgres (5452) und für `--e2e` Mailpit lokal
(`docker compose up -d db mailpit`).
```bash
scripts/build-local.sh --dry-run        # prüfen und bauen, nichts pushen
scripts/build-local.sh                  # prüfen, bauen, nach ghcr.io pushen
scripts/build-local.sh --skip-checks    # nur bauen und pushen (Prüfungen liefen gerade)
mw container recreate c-xu5rmk -p p-af2zj7 --pull --force   # web, dann /health abwarten
mw container recreate c-p52mqe -p p-af2zj7 --pull --force   # sync
```
Das Skript loggt sich mit `gh auth token | docker login ghcr.io -u herrlen --password-stdin` ein
(Token wird nie ausgegeben). Auf Apple Silicon läuft der amd64-Build emuliert und dauert einige
Minuten.

**Neue Umgebungsvariablen zuerst eintragen:** Kommt mit einer Version eine Pflicht-Variable dazu
(z. B. `SYNC_SECRET` ab Sprint 3), starten web und sync ohne sie nicht – die App liefert 500, sync
503 (12.10.: so passiert, ca. 5 Minuten Ausfall). Reihenfolge: Wert in `deploy/.env` eintragen,
`mw stack deploy …` (übernimmt die Konfiguration, startet aber nichts neu, wenn sich nur Werte
ändern), danach beide Container mit `recreate --pull --force` neu erstellen.

**Datenbank-Migrationen:** Sie laufen beim Start des web-Containers. Bringt eine Version eine
Migration mit (Sprint 5a: Spalte `board.locked`; Sprint 5b: Tabellen `comment` und
`board_version`), zuerst web neu erstellen und `/health` abwarten, danach sync – der neue
Sync-Server liest die neue Spalte und schreibt Versionen. Neue Umgebungsvariablen gab es in
Sprint 5a und 5b keine. Migration `0006_workspace_domain` (Spalte `workspace.domain`, 17.10.)
braucht nur web neu; der laufende sync kommt mit der zusätzlichen Spalte zurecht. Ein neues
sync-Image liest sie mit (`findMembership`) – sync also, wenn überhaupt, erst nach web.

**Betreiber-Übersicht (17.10., ADR-003):** Migration `0007_workspace_locked` (Spalte
`workspace.locked_at`) und die neue Variable `SUPERADMIN_EMAILS` (nur web, Stack-Variable aus
`deploy/.env`, in `compose.mittwald.yml` als `${SUPERADMIN_EMAILS:-}`). Ohne Wert startet web
normal, `/admin` ist dann für alle 404. Reihenfolge: Adresse in `deploy/.env` eintragen,
`mw stack deploy …`, web mit `recreate --pull --force` neu und `/health` abwarten, **danach sync
neu** – erst das neue sync-Image verweigert gesperrten Workspaces die Verbindung (das alte läuft
mit der neuen Spalte weiter, setzt die Sperre aber im Live-Sync nicht durch).

**Sicherheitshärtung (17.10., ADR-004):** keine Migration, web **und** sync neu. Neue optionale
Variable `TRUSTED_PROXIES` (nur web, in `compose.mittwald.yml` als `${TRUSTED_PROXIES:-}`; leer =
private Netze, siehe unten). Reihenfolge: `mw stack deploy …`, web mit `recreate --pull --force`
und `/health` abwarten, danach sync. Das neue sync-Image erwartet Tickets mit `jti` (neues
web-Image) – ein altes Ticket ohne `jti` nimmt es weiter an. Alte Browser-Tabs verbinden nach dem
sync-Neustart von selbst neu. Danach prüfen:
`curl -sI https://app.wytboard.com/login | grep -iE "content-security|x-frame|nosniff|referrer|permissions"`
zeigt die Header, ein Board zeigt „Live“, und `https://sync.wytboard.com/health` nennt keine Räume
mehr. Schließcodes des Sync-Servers: 4409 Rolle geändert (Browser lädt neu), 4413 Board zu groß,
4420 zu viele Nachrichten, 1013 Rechteprüfung gerade nicht möglich (Browser verbindet neu).

**Registrierung (18.10., ADR-005):** Migration `0008_pending_registration` (neue Tabelle, rein
additiv), keine neue Variable, nur web neu (`recreate --pull --force`, `/health` abwarten); sync
bleibt. Danach prüfen: `https://app.wytboard.com/registrieren` mit einer eigenen Adresse
durchspielen (Mail „Bestätige deine Registrierung bei wytboard“, Link, Passwort, Onboarding) und
`https://app.wytboard.com/login` zeigt „Noch kein Konto? Registrieren“. Mails gehen über denselben
SMTP-Versand wie Anmeldelinks.

**Anmeldelink nur für vorhandene Konten (19.10., ADR-005 Nachtrag):** keine Migration, keine
neue Variable, nur web neu (`recreate --pull --force`). Prüfen: auf `https://app.wytboard.com/login`
eine Adresse ohne Konto eingeben → „Schau in dein Postfach“, Mail „Für diese Adresse gibt es noch
kein wytboard-Konto“ mit „Jetzt registrieren“ (Adresse im Formular vorausgefüllt); mit einer
vorhandenen Adresse kommt der Anmeldelink wie bisher.

**Nur Firmen-Adressen (19.10., ADR-007):** keine Migration. Neue optionale Variable
`TESTER_EMAILS` (nur web, in `compose.mittwald.yml` als `${TESTER_EMAILS:-}`; kommagetrennte
Test-Konten, die trotz Freemail-Adresse Konten bekommen und eingeladen werden dürfen, ohne
Betreiber-Rechte). `SUPERADMIN_EMAILS` ist automatisch ausgenommen. Reihenfolge: Werte in
`deploy/.env`, `mw stack deploy …`, web mit `recreate --pull --force`. Bestehende Konten mit
Freemail-Adresse bleiben nutzbar. Prüfen: `https://app.wytboard.com/registrieren` mit einer
@gmail.com-Adresse → „Bitte nutze deine Firmen-E-Mail-Adresse.“, keine Mail; Einladung an eine
@gmx.de-Adresse → Meldung mit der Adresse; „Mit Google anmelden“ mit einem privaten Google-Konto
→ zurück auf `/login` mit derselben Meldung, kein Konto in der Datenbank.

**MCP-Server für Claude (19.10., ADR-008, Sprint 9):** Migration `0009_mcp` (rein additiv:
`api_token`, OAuth-Tabellen, `oauth_workspace`), neue optionale Variable `SYNC_INTERNAL_URL` (nur
web, in `compose.mittwald.yml` mit Vorgabe `ws://sync:3001`). Nur web neu; sync bleibt
unverändert. Reihenfolge: `mw stack deploy …` (übernimmt die neue Variable), web mit
`recreate --pull --force`, `/health` abwarten (Log: `Migrationen angewendet`). Prüfen siehe §11.

**AGB, AVV und OG-Bild (19.10., Sprint 7b):** keine Migration, keine neue Variable, nur web neu.
Prüfen: `https://wytboard.com/agb` und `/avv` erreichbar und in `https://wytboard.com/sitemap.xml`,
`curl -sI https://wytboard.com/og.png` antwortet `200 image/png`, und
`curl -s https://wytboard.com/vorlagen/retro | grep -o '<meta property="og:image"[^>]*>'` zeigt
`https://wytboard.com/og.png`. Vorschau testen z. B. mit dem LinkedIn Post Inspector.

**Reichweitenmessung und Livegang (18.10., ADR-006):** keine Migration. Neue optionale Variablen
`MATOMO_URL`, `MATOMO_SITE_ID`, `MATOMO_TOKEN` (nur web, in `compose.mittwald.yml` als `${…:-}`;
erst mit allen dreien an) und der Schalter `SITE_INDEXABLE=true`. Reihenfolge: Matomo nach §10
vorbereiten, Werte in `deploy/.env` eintragen, `mw stack deploy …`, web mit
`recreate --pull --force` und `/health` abwarten. sync nur neu erstellen, damit auch
`sync.wytboard.com` den Header `X-Robots-Tag` sendet (keine Abhängigkeit zu web, kann später
passieren). Danach prüfen:
```bash
curl -sI https://app.wytboard.com | grep -i x-robots-tag              # noindex, nofollow
curl -sI https://app.wytboard.com/api/auth/get-session | grep -i x-robots-tag
curl -sI https://sync.wytboard.com/health | grep -i x-robots-tag     # erst nach sync-Neustart
curl -sI https://wytboard.com | grep -i x-robots-tag                  # nichts
curl -s https://wytboard.com | grep -o '<meta name="robots"[^>]*>'   # index, follow
curl -s https://wytboard.com/robots.txt                               # Allow: / … Sitemap: https://wytboard.com/sitemap.xml
curl -s https://app.wytboard.com/robots.txt                           # User-agent: * / Allow: /  (bewusst kein Disallow)
curl -sI https://wytboard.com/sitemap.xml                             # 200, application/xml
curl -sI https://app.wytboard.com/sitemap.xml | head -1               # 404
curl -sI https://wytboard.de/preise | grep -i location                # https://wytboard.com/preise (301)
curl -sI https://www.wytboard.com/vorlagen | grep -i location         # https://wytboard.com/vorlagen (301)
curl -sI https://wytboard.com/stat.js | head -1                       # 200
curl -s -o /dev/null -w '%{http_code}\n' -X POST -H 'Sec-GPC: 1' 'https://wytboard.com/stat?action_name=gpc-test'  # 204, kommt nicht in Matomo an
dig TXT wytboard.com +short                                           # z. B. google-site-verification (Search Console), SPF
```
Dann in Matomo → Besucher → Echtzeit: Startseite öffnen, über „Kostenlos starten“ in die App,
anmelden, ein Board öffnen – ein Besuch mit `wytboard.com/Startseite`, Event
`Marketing / CTA Click / header`, `app.wytboard.com/…` mit `:id` statt Kennungen, Event
`Collab / Session joined`. Danach auf `https://wytboard.com/datenschutz` „Messung auf diesem Gerät
deaktivieren“ klicken: In den Entwicklerwerkzeugen steht das Cookie `wyt_optout` mit Domain
`.wytboard.com`; weder auf wytboard.com noch auf app.wytboard.com lädt `/stat.js`, Echtzeit zeigt
nichts Neues. Wieder aktivieren. In der Search Console die Sitemap einreichen.

**Papierkorb leert sich selbst (23.10.):** keine Migration, keine neue Variable, kein
Cronjob – nur web neu (`recreate --pull --force`). Der web-Prozess löscht eine Minute nach dem
Start und dann alle sechs Stunden Boards, die länger als 30 Tage im Papierkorb liegen, samt ihren
Dateien (`src/lib/trash-purge.ts`). Prüfen: im Log von web erscheint
`Papierkorb: <n> Boards endgültig gelöscht`, sobald es etwas zu löschen gab (sonst nichts),
`Papierkorb: Aufräumen fehlgeschlagen` heißt: Datenbank nicht erreichbar, der nächste Lauf versucht
es erneut.

**Client-IP hinter dem mittwald-Proxy (`TRUSTED_PROXIES`):** Better Auth zählt Anmeldeversuche je
IP aus `X-Forwarded-For`. Annahme: Der mittwald-Ingress steht im privaten Netz und hängt die echte
Client-IP hinten an. Die App liest den Header von rechts und überspringt alle Einträge aus
`TRUSTED_PROXIES` (Vorgabe `127.0.0.0/8, 10.0.0.0/8, 172.16.0.0/12, 192.168.0.0/16,
100.64.0.0/10, ::1/128, fc00::/7, fe80::/10`); was ein Client selbst mitschickt, steht weiter
links und zählt nicht. Hat der Ingress eine öffentliche Adresse, diese (bzw. ihr Netz) in
`deploy/.env` als `TRUSTED_PROXIES=` ergänzen – sonst teilen sich alle Personen einen Zähler.
Prüfen lässt sich das nur live (Container-Log von Better Auth: Warnung „could not determine a
client IP“ bedeutet: kein vertrauenswürdiger Eintrag gefunden).

**`COOKIE_DOMAIN` (Risiko, bewusst unverändert):** Live steht `COOKIE_DOMAIN=wytboard.com`, das
Session-Cookie gilt damit für **alle** Subdomains – auch `sync.` und `mcp.` und jede künftige.
Wer eine Subdomain kontrolliert (Fehlkonfiguration, übernommener DNS-Eintrag, XSS auf einer
anderen App unter `*.wytboard.com`), kann Sitzungen lesen oder Cookies setzen. Die
Marketing-Site braucht heute keine Sitzung. Empfehlung (Backlog): `COOKIE_DOMAIN` leeren, damit
das Cookie nur für `app.wytboard.com` gilt – alle sind danach einmal abgemeldet; das Sprach-Cookie
würde dann nicht mehr zwischen Website und App geteilt. Bis dahin keine fremden Dienste unter
`*.wytboard.com` betreiben.

## 7. Backups

Ab Sprint 9 kommen ein `pg_dump`-Cronjob und ein Restore-Test dazu. Bis dahin sichert nur das
mittwald-Projektbackup. Prüfen, ob es Container-Volumes einschließt.

## 8. Google-Login einrichten

1. Google Cloud Console → neues Projekt „wytboard“:
   https://console.cloud.google.com/projectcreate
2. OAuth-Zustimmungsbildschirm: Typ „Extern“, App-Name „wytboard“, Support-Mail, Domain
   `wytboard.com`, Bereiche nur `openid`, `email`, `profile` (keine Prüfung durch Google nötig).
   https://console.cloud.google.com/auth/overview
3. Anmeldedaten → „OAuth-Client-ID erstellen“ → Webanwendung:
   https://console.cloud.google.com/apis/credentials
   - Autorisierte JavaScript-Quellen: `https://app.wytboard.com`
   - Autorisierte Weiterleitungs-URI: `https://app.wytboard.com/api/auth/callback/google`
4. Client-ID und Secret in `deploy/.env` eintragen (`GOOGLE_CLIENT_ID`, `GOOGLE_CLIENT_SECRET`),
   dann `mw stack deploy …` wie in §3. Der Button „Mit Google anmelden“ erscheint danach von selbst.

## 9. KI einrichten (Sprint 6)

Auf dem Server ist **nichts** einzurichten: Jeder Workspace hinterlegt seinen eigenen
Anthropic-API-Schlüssel, die Kosten laufen über dessen Anthropic-Konto.

1. Schlüssel im eigenen Anthropic-Konto anlegen: https://platform.claude.com/settings/keys
2. In wytboard: Workspace → „Einstellungen“ → Schlüssel eintragen (nur Admins). Er wird bei
   Anthropic geprüft und verschlüsselt gespeichert.
3. „KI in diesem Workspace erlauben“ anhaken und speichern, Board öffnen, „KI“ → Anfrage.

**Wichtig:** Die Schlüssel sind mit `ENCRYPTION_KEYS` verschlüsselt (AES-256-GCM, Format
`v1:<keyId>:…`, an den Workspace gebunden; SECURITY.md). Ohne `ENCRYPTION_KEYS` gilt ein aus
`AUTH_SECRET` abgeleiteter Übergangs-Key (keyId `auth`). Werte aus der Zeit davor (`v1.…`) und
mit dem Übergangs-Key hebt `node /migrate/dist/migrate-secrets.js` auf den aktiven Key – erst mit
`--dry-run`, nur nach Backup. Danach lässt sich `AUTH_SECRET` wechseln, ohne dass Schlüssel verloren
gehen. Ohne diesen Schritt müssten die Workspaces ihren Schlüssel nach einem Wechsel neu eintragen.

**Prüfen ohne Board:** `ANTHROPIC_API_KEY=… pnpm --filter @wytboard/ai smoke "Erstelle eine Kampagnen-Roadmap Q1"`
gibt die erzeugte Beschreibung und den Token-Verbrauch aus (wenige Cent).

## 10. Matomo (Reichweitenmessung, ADR-006)

Matomo läuft unter `analytics.klatxt.de` (eigenes Projekt bei mittwald, wie für inhouseticket).
Der Browser spricht nur mit `/stat` und `/stat.js` auf wytboard.com bzw. app.wytboard.com;
`apps/web/src/lib/matomo.ts` reicht weiter, kürzt die IP vorher (IPv4 /16, IPv6 /48) und setzt
`idsite`, `rec`, `token_auth` selbst. Ohne Cookies, ohne Browser-Merkmale und Ladezeiten
(`disableBrowserFeatureDetection`, `disablePerformanceTracking`), kein Link-Tracking, kein
Heartbeat. Kein Cookie-Banner (Begründung ADR-006, Datenschutz Abschnitt 8). Ohne `MATOMO_URL`,
`MATOMO_SITE_ID` und `MATOMO_TOKEN` ist alles aus (kein Tracker, `/stat` antwortet 404).

Absicherung:
- `/stat` nimmt nur Parameter aus einer **Allowlist** an (`apps/web/src/lib/matomo-params.ts`):
  Seitenaufruf und Events (Browser-Merkmale und Ladezeiten fallen weg, auch wenn ein alter Tracker
  sie schickt). `token_auth`, `cip`, `cid`, `uid`, `cdt`,
  `ua`, `country`/`region`/`city`/`lat`/`long`, `idsite`, `rec`, `new_visit`, `lang` und `_*` setzt
  nie der Browser. Body höchstens 16 KB (gezählt gelesen), 120 Aufrufe je IP und Minute (im
  Speicher). `/stat` und `/stat.js` laufen nicht durch den Proxy (`src/proxy.ts`).
- **Widerspruch:** Cookie `wyt_optout=1` (Schalter in der Datenschutzerklärung, 400 Tage, für
  `COOKIE_DOMAIN` bzw. wytboard.com, damit es auch in der App gilt), Do Not Track und Global
  Privacy Control. Dann bindet das Root-Layout den Tracker nicht ein, der Client prüft vor jedem
  Aufruf, und `/stat` antwortet 204 ohne Weiterleitung (`src/lib/tracking-optout.ts`).
- **`/stat.js` ist eingecheckt** (`apps/web/public/stat.js`): `matomo.js` aus dem offiziellen
  Release **5.14.1** (BSD-3, unverändert, SHA-256
  `cf75a64173bf9134e5013b1d6c5e00a63c5d5239cc952e3a0a99529facd0b344`, byte-gleich mit
  inhouseticket). Prettier und ESLint lassen die Datei aus. Aktualisieren nach einem Matomo-Update
  (optional, der Tracker ist abwärtskompatibel):
  `curl -fsSL https://raw.githubusercontent.com/matomo-org/matomo/<version>/matomo.js -o apps/web/public/stat.js`,
  Hash und Version hier nachtragen.
- **`MATOMO_TOKEN` gehört einem eigenen Benutzer nur mit Recht „Schreiben“ auf Site 6** – nie ein
  Superuser-Token. Es wird nur serverseitig gesetzt (für `cip`), der Browser sieht es nie.

Einrichten in Matomo (Superuser):
1. Website mit **ID 6** prüfen bzw. anlegen: Name `wytboard`, URLs `https://wytboard.com` **und**
   `https://app.wytboard.com` (ein Funnel), Zeitzone Europe/Berlin, eigene IP ausschließen.
   „Nur Tracking auf diesen Domains“ einschalten.
2. Eigenen Benutzer für den Proxy anlegen (z. B. `wytboard-proxy`), **kein** Superuser, Recht
   **Schreiben** nur auf Site 6; für ihn ein Token erzeugen (nur HTTPS-POST erlauben).
3. Werte in `deploy/.env` (§3) und ausrollen wie in §6 („Reichweitenmessung und Livegang“).
4. Löschung nach 12 Monaten (Zusage der Datenschutzerklärung) nur für diese Site, wie bei
   inhouseticket (`core:delete-logs-data --idsite=6`), nicht über die globale Einstellung.
5. Optional Ziele/Trichter: `Account / Signup completed`, `Board / Created`,
   `Collab / Session joined` (Events siehe ADR-006).

## 11. MCP-Server für Claude (ADR-008)

Adresse: **`https://app.wytboard.com/mcp`** (Streamable HTTP, kein eigener Container, kein
`mcp.wytboard.com`). Die Web-App schreibt Board-Änderungen über den Sync-Server
(`SYNC_INTERNAL_URL`, im Stack `ws://sync:3001`; mit `SYNC_INTERNAL_URL=" "` in `deploy/.env` geht
es stattdessen über `wss://sync.wytboard.com`). Ist sync nicht erreichbar, lesen die Werkzeuge den
gespeicherten Stand; Schreiben meldet „nicht erreichbar“.

**Claude verbinden (Len, einmalig je Gerät bzw. Konto):**

1. **claude.ai / Claude Desktop (empfohlen):** Einstellungen → Konnektoren → „Benutzerdefinierten
   Konnektor hinzufügen“ → URL `https://app.wytboard.com/mcp` → „Verbinden“. Es öffnet sich
   wytboard: anmelden, auf „Zugriff erlauben?“ den Workspace wählen und erlauben (Host muss
   `claude.ai` bzw. `claude.com` sein, sonst steht dort „Nicht verifizierte Anwendung“). Trennen:
   Workspace → „Claude“ → „Deine verbundenen Apps“.
2. **Claude Code:** Workspace → „Claude“ → API-Token anlegen (nur Owner/Admin), den angezeigten
   Befehl kopieren und ausführen:
   ```bash
   claude mcp add --transport http wytboard https://app.wytboard.com/mcp \
     --header "Authorization: Bearer wyt_…"
   ```
   Das Token erscheint nur einmal; es handelt mit den Rechten der Person, die es anlegt, und gilt
   nur für diesen Workspace. Widerrufen auf derselben Seite (wirkt beim nächsten Aufruf).

Werkzeuge: `list_boards`, `get_board`, `search_boards`, `summarize_board` (Gliederung ohne KI –
Claude fasst selbst zusammen), `create_sticky`, `create_frame`, `add_mindmap`, `create_board`
(neues Board, leer oder aus der Startvorlage `kanban`/`retro`, Titel bis
`TECH_LIMITS.boardTitleMaxLength` = 120 Zeichen, Board-Limit des Plans wie im Dashboard; ab
Workspace-Rolle Mitglied, nicht für Gäste). Schreiben ab Rolle „Bearbeiten“, bei gesperrtem Board
nur der Owner; Grenzen in `TECH_LIMITS.mcp*`.

Prüfen nach dem Ausrollen:
```bash
curl -s -o /dev/null -w '%{http_code}\n' -X POST https://app.wytboard.com/mcp            # 401
curl -sI -X POST https://app.wytboard.com/mcp | grep -iE "www-authenticate|x-robots-tag"   # resource_metadata=…, noindex
curl -s https://app.wytboard.com/.well-known/oauth-protected-resource/mcp                  # resource …/mcp
curl -s https://app.wytboard.com/.well-known/oauth-authorization-server/api/auth | head -c 200
```
Dann in Claude „Welche Boards gibt es?“ und „Lege im Board X ein Sticky ‚Hallo von Claude‘ an“ –
das Sticky erscheint in einem offenen Browser-Tab sofort. Im web-Log je Werkzeug eine Zeile
`[mcp] {"tool":…,"workspace":…,"token":…,"ok":true,"ms":…}` (ohne Inhalte).

Rate-Limits liegen im Speicher des web-Containers (eine Instanz); bei mehreren Instanzen nach Redis
(Backlog).
