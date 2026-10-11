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

> Mit „prüfen“ markierte Stellen sind nicht gegen ein echtes mittwald-Projekt getestet. Bitte beim
> ersten Durchgang bestätigen oder hier korrigieren.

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

### Variante A: per CLI aus der Compose-Datei (empfohlen)

1. `deploy/.env` anlegen (nicht einchecken, steht in `.gitignore`):
   ```bash
   POSTGRES_PASSWORD=<openssl rand -base64 24>
   AUTH_SECRET=<openssl rand -base64 32>
   ```
2. Stack ausrollen:
   ```bash
   mw stack deploy -c deploy/compose.mittwald.yml --env-file deploy/.env
   mw stack ps
   ```
   Prüfen: ob mittwald `${…}`-Variablen aus der Env-Datei in die Container übernimmt und die
   benannten Volumes anlegt (`mw volume list`).

### Variante B: im mStudio von Hand

Je Container unter Projekt → Container → „Container anlegen“:

| Container | Image | Port | Volume | Umgebungsvariablen |
| --- | --- | --- | --- | --- |
| `db` | `postgres:16-alpine` | – | `pgdata` → `/var/lib/postgresql/data` | `POSTGRES_USER=wytboard`, `POSTGRES_PASSWORD`, `POSTGRES_DB=wytboard` |
| `redis` | `redis:7-alpine` | – | `redisdata` → `/data` | Befehl `redis-server --appendonly yes` |
| `web` | `ghcr.io/herrlen/wytboard-web:latest` | 3000 | `assets` → `/data/assets` | `APP_URL=https://app.wytboard.com`, `MARKETING_URL=https://wytboard.com`, `DATABASE_URL`, `REDIS_URL=redis://redis:6379`, `AUTH_SECRET` |
| `sync` | `ghcr.io/herrlen/wytboard-sync:latest` | 3001 | `assets` → `/data/assets` | `PORT=3001`, `DATABASE_URL` |

`DATABASE_URL=postgres://wytboard:<POSTGRES_PASSWORD>@db:5432/wytboard`. Prüfen: ob die Container
sich im Projekt über ihren Namen (`db`, `redis`) erreichen.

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

CLI (Container-IDs aus `mw container list`):
```bash
mw domain virtualhost create --hostname wytboard.com      --path-to-container /:<web-id>:3000/tcp
mw domain virtualhost create --hostname app.wytboard.com  --path-to-container /:<web-id>:3000/tcp
mw domain virtualhost create --hostname sync.wytboard.com --path-to-container /:<sync-id>:3001/tcp
mw domain virtualhost create --hostname www.wytboard.com  --path-to-url /:https://wytboard.com
mw domain virtualhost create --hostname wytboard.de       --path-to-url /:https://wytboard.com
mw domain virtualhost create --hostname www.wytboard.de   --path-to-url /:https://wytboard.com
```

Prüfen, dass die Weiterleitungen **301** liefern und den Pfad behalten:
```bash
curl -sI https://wytboard.de/preise | grep -iE '^(HTTP|location)'
# erwartet: HTTP/2 301 und location: https://wytboard.com/preise
```
Behält mittwald den Pfad nicht oder antwortet mit 302: im Backlog eine Weiterleitung in
`proxy.ts` vorsehen (Host `wytboard.de` → 301), die Domains dann auf den `web`-Container legen.

## 5. Prüfen

```bash
curl -s https://app.wytboard.com/health   # {"status":"ok","service":"web"}
curl -s https://sync.wytboard.com/health  # {"status":"ok","service":"sync"}
curl -s https://wytboard.com/ | grep -o "bald verfügbar"
curl -s https://app.wytboard.com/ | grep -o "Anmelden"
```

### WebSocket-Spike (Risiko aus dem Sprintplan)

```bash
npx wscat -c wss://sync.wytboard.com/echo
> hallo          # kommt als "< hallo" zurück
```

Zu klären und hier festzuhalten:

1. **Upgrade:** Klappt der Handshake überhaupt (Status 101)? Falls nicht, setzt der Ingress die
   Header `Upgrade`/`Connection` nicht durch.
2. **Leerlauf-Timeout:** Verbindung offen lassen, 2–3 Minuten nichts senden, dann `hallo`. Der
   Server pingt alle 25 s; trennt der Ingress trotzdem, Zeitpunkt notieren.
3. **Lange Sitzung:** 30 Minuten offen lassen.

Ergebnis: ________ (Datum, Befund)

Fallback, falls `sync.wytboard.com` keine WebSockets durchlässt: Sync unter
`app.wytboard.com/sync` als zweite Pfad-Zuordnung auf denselben Hostnamen
(`--path-to-container /sync:<sync-id>:3001/tcp`), siehe Risikoliste in `SPRINTPLAN.md`.

## 6. Neue Version ausrollen

1. Push auf `main` → CI baut und pusht `latest` und `sha-…`
2. Container neu erstellen, damit das neue Image gezogen wird:
   ```bash
   mw container recreate <web-id>
   mw container recreate <sync-id>
   ```
   Prüfen, ob `recreate` das Image neu zieht. Alternativ automatisch:
   `mw stack set-update-schedule` (siehe `mw stack set-update-schedule --help`).
3. `/health` prüfen. Rollback: Image-Tag im Container auf ein älteres `sha-…` setzen.

## 7. Backups

Ab Sprint 9 kommen ein `pg_dump`-Cronjob und ein Restore-Test dazu. Bis dahin sichert nur das
mittwald-Projektbackup. Prüfen, ob es Container-Volumes einschließt.
