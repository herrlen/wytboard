# Krypto- & Sicherheits-Audit – wytboard

Stand: 06.11.2026 · Basis `origin/main` `e191edf` · Branch `security/krypto-audit` · Modus: `fix` (Freigabe Len)
Grundlage: OWASP ASVS 4/5, OWASP Cryptographic/Password Storage Cheat Sheets, BSI TR-02102, DSGVO Art. 32.

## Kurzfazit

Die Grundlage ist gut: nur `node:crypto`, CSPRNG überall, alle Link-Tokens (Anmeldelink, Zurücksetzen,
Registrierung, Einladung, API-Token, OAuth-Access/Refresh/Codes) nur als SHA-256-Hash, Share-Links als
`<id>.<HMAC>`, Sync-Tickets HMAC-signiert mit 60 s und Einmal-`jti`, SMTP nur mit TLS, CSP mit Nonce.

Die Lücken lagen an vier Stellen (alle in diesem Branch behoben, siehe „Umsetzung“):

1. **Next.js 16.4.0 mit zwei kritischen RCE-Lücken** (Image Optimization, `use cache`) und einem DoS.
2. **KI-Schlüssel der Workspaces (K3)**: AES-256-GCM, aber ohne AAD und ohne `keyId`, Key direkt aus
   `AUTH_SECRET` – Werte zwischen Workspaces kopierbar, Rotation von `AUTH_SECRET` = Datenverlust.
3. **Passwörter** mit Better Auths scrypt (32 MiB), unter dem OWASP-Minimum und nicht Argon2id.
4. **Google-OAuth-Tokens** im Klartext in `account`, **HSTS fehlte** ganz.

Kein offenes Finding ist „Kritisch“ oder „Hoch“. Offen sind nur Punkte, die Produktion oder Len betreffen.

| Phase               | Ampel vorher → nachher | Kurz                                                                                                                              |
| ------------------- | ---------------------- | --------------------------------------------------------------------------------------------------------------------------------- |
| 1 Transport         | 🟡 → 🟢                | HSTS fehlte (gefixt). Cookies `__Secure-`/HttpOnly/SameSite=Lax, SMTPS/STARTTLS-Pflicht, `wss://`. Stack-intern ohne TLS (Prüfen) |
| 2 Data at Rest      | 🔴 → 🟢                | KI-Schlüssel jetzt `v1:<keyId>:…` mit AAD; Google-Tokens werden nicht mehr gespeichert. K2-Inhalte bewusst Klartext               |
| 3 Passwörter        | 🟡 → 🟢                | Argon2id m=64 MiB, t=3, p=1, Rehash beim Login; Rate-Limits je IP und Adresse                                                     |
| 4 Tokens/Sessions   | 🟢                     | Hashes, HMAC, `timingSafeEqual`, Einmal-Tickets; kleine Restpunkte (F-11, F-12)                                                   |
| 5 Schlüssel/Secrets | 🟡 → 🟢                | `ENCRYPTION_KEYS` mit `keyId`/HKDF/Rotation; gitleaks: keine echten Funde. Setzen in Produktion offen                             |
| 6 Verbotene Muster  | 🟢                     | `Math.random` im Slug, Modulo-Bias bei Gast-IDs behoben; sonst nichts                                                             |
| 8 Basis-Checks      | 🔴 → 🟢                | next/nodemailer/body-parser/qs/fast-uri aktualisiert; offen nur Dev-Abhängigkeiten                                                |
| 9 DSGVO             | –                      | Textbaustein unten                                                                                                                |

---

## Phase 0 – Inventar

**Stack:** pnpm 10 + Turborepo, Node 24 (ab jetzt ≥ 24.7), Next.js 16.4 (`apps/web`: Marketing + App + MCP unter
`/mcp`), WebSocket-Sync-Server mit Yjs (`apps/sync`), Drizzle 0.45 + postgres-js, Better Auth 1.7.7 (Magic Link,
E-Mail/Passwort, Google, eigene Registrierung, `@better-auth/oauth-provider` für Claude-Connectoren).

**Datenspeicher:**

- PostgreSQL 16 als Container im mittwald-Stack (Volume `pgdata`, kein veröffentlichter Port)
- Redis 7 im Stack (Volume `redisdata`) – vom Code derzeit **nicht genutzt** (Rate-Limits und Ticket-`jti` liegen im
  Prozessspeicher, eine Instanz je Dienst)
- Volume `assets` (`/data/assets`): Uploads und Vorschaubilder, außerhalb des Webroots, Auslieferung nur über
  `/api/assets/[id]` mit Rechteprüfung
- Backups: nur das mittwald-Projektbackup (DEPLOYMENT.md §7, `pg_dump` geplant)

**Externe Verbindungen:** SMTP `mail.agenturserver.de:465` (SMTPS), Anthropic API mit dem Schlüssel des Workspaces
(`@anthropic-ai/sdk`, HTTPS), Google OAuth, eigenes Matomo `analytics.klatxt.de` (serverseitig über `/stat`, HTTPS),
eingehend OAuth 2.1/MCP für claude.ai. Kein Shopify, keine Zahlungsanbieter, keine eigenen Webhooks.

### Datenklassifizierung

| Klasse | Objekt (Tabelle.Spalte bzw. Ort)                                                                                                   | Schutz                                                                     |
| ------ | ---------------------------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------- |
| K3     | `account.password`, `pending_registration.password_hash`                                                                           | **Argon2id** (neu), Altbestand scrypt bis zum nächsten Login               |
| K3     | `workspace.ai_key_encrypted` (Anthropic-Schlüssel)                                                                                 | AES-256-GCM `v1:<keyId>:…`, AAD = Workspace (neu; Altformat bis Migration) |
| K3     | `account.access_token/refresh_token/id_token` (Google)                                                                             | werden **nicht mehr gespeichert**; Altbestand leert `migrate-secrets`      |
| K3     | `oauth_client.client_secret`                                                                                                       | Better Auth `symmetricEncrypt` (Key aus `AUTH_SECRET`) ✓                   |
| K3     | `oauth_access_token.token`, `oauth_refresh_token.token`, Codes in `verification`                                                   | SHA-256 (`storeTokens.hash`) ✓; `rotation_replay_response` verschlüsselt ✓ |
| K3     | `api_token.token_hash`, `invitation.token_hash`, `pending_registration.token_hash`                                                 | SHA-256 ✓                                                                  |
| K3     | `verification` (Anmeldelink, Zurücksetzen)                                                                                         | gehasht (`storeToken: "hashed"`, `reset-password:` hashed) ✓               |
| K3     | Share-Links                                                                                                                        | nur Link-ID in der DB, Token = ID + HMAC(`AUTH_SECRET`) ✓                  |
| K3     | `session.token`                                                                                                                    | Klartext (Better-Auth-Standard; Cookie signiert), siehe F-12               |
| K3     | Env: `AUTH_SECRET`, `SYNC_SECRET`, `ENCRYPTION_KEYS`, `POSTGRES_PASSWORD`, `SMTP_PASSWORD`, `GOOGLE_CLIENT_SECRET`, `MATOMO_TOKEN` | nur `deploy/.env` bzw. mittwald-Stack ✓                                    |
| K2     | `user` (Name, E-Mail, Bild-URL), `workspace_member`, `invitation.email`, `pending_registration`                                    | Klartext                                                                   |
| K2     | `board_document.state`, `board_version.state` (Yjs), Kommentare, Board-Titel, Assets im Volume                                     | Klartext, Zugriff nur über Rechteprüfung (F-08)                            |
| K2     | `session.ip_address/user_agent`                                                                                                    | Klartext                                                                   |
| K1     | Logs (nur Fehlernamen/IDs, keine Adressen oder Tokens), Rate-Limit-Zähler (HMAC der Adresse)                                       | –                                                                          |
| K0     | Marketing-Seiten, Vorlagen, `/og.png`                                                                                              | –                                                                          |

**Wo liegen Secrets:** Produktion nur in `deploy/.env` (gitignored) → Umgebungsvariablen im mittwald-Stack
(`deploy/compose.mittwald.yml` mit `${…}`-Platzhaltern). Lokal `.env` (gitignored), `.env.example` nur mit leeren
Werten. In `docker-compose.yml` und `playwright.config.ts` stehen erkennbar lokale Test-Secrets („lokal-nur-…“,
„e2e-nur-…“) – kein Produktionsgeheimnis. Die Env-Prüfung (`parseEnv`) nennt bei Fehlern nur Variablennamen.

---

## Findings

| ID   | Schwere      | Phase | Datei:Zeile                                                                   | Problem                                                                                                                                                                                                                                                                                       | Fix                                                                                                                                                                                                                 | Aufwand       |
| ---- | ------------ | ----- | ----------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------- |
| F-01 | **Kritisch** | 8     | `apps/web/package.json` (`next` 16.4.0)                                       | Zwei unauthentifizierte RCE-Lücken (Image Optimization API, `use cache`) und ein DoS über Server Actions (GHSA, `pnpm audit`).                                                                                                                                                                | `next`/`eslint-config-next` auf 16.4.1. ⚡                                                                                                                                                                          | S             |
| F-02 | **Hoch**     | 2/5   | `apps/web/src/lib/secret-box.ts`, `ai-key.ts`                                 | KI-Schlüssel (K3) AES-256-GCM **ohne AAD und ohne keyId**, Key per HKDF direkt aus `AUTH_SECRET`. Ein Wert lässt sich mit DB-Schreibzugriff in einen anderen Workspace kopieren; ein Wechsel von `AUTH_SECRET` (z. B. nach Leak) macht alle Schlüssel unlesbar – keine Rotation möglich.      | Zentrales Modul `@wytboard/shared/crypto`: `v1:<keyId>:<base64url(nonce‖ct‖tag)>`, AAD = `workspace.ai_key:<id>`, Master-Keys aus `ENCRYPTION_KEYS`, DEK per HKDF je Zweck. Altformat lesbar, Migration per Skript. | M             |
| F-03 | **Hoch**     | 8     | `@modelcontextprotocol/sdk` → `express` → `body-parser` 2.3.0                 | DoS über nachgestellte Bytes im Body (GHSA). Dazu `qs` (moderat) und `fast-uri` (moderat/niedrig).                                                                                                                                                                                            | pnpm-Overrides auf `body-parser` ≥ 2.4.0, `qs` ≥ 6.16.1, `fast-uri` ≥ 3.1.9. ⚡                                                                                                                                     | S             |
| F-04 | Mittel       | 3     | Better Auth 1.7.7 Standard, `apps/web/src/lib/auth.ts`                        | Passwort-Hash mit **scrypt N=2^14, r=16 (32 MiB)** – unter dem OWASP-Minimum, nicht Argon2id.                                                                                                                                                                                                 | `emailAndPassword.password` = Argon2id (m=64 MiB, t=3, p=1) über `node:crypto` (keine neue Abhängigkeit), PHC-Format; scrypt weiter prüfbar, **Rehash nach erfolgreichem Login**.                                   | M             |
| F-05 | Mittel       | 2/4   | `apps/web/src/lib/auth.ts` (kein Hook auf `account`)                          | Google **Access-, Refresh- und ID-Token** im Klartext in `account` (in jedem Dump). wytboard nutzt sie nach der Anmeldung nicht.                                                                                                                                                              | Database-Hook `account.create/update.before` setzt sie auf null; Altbestand leert `migrate-secrets`. ⚡                                                                                                             | S             |
| F-06 | Mittel       | 1     | `apps/web/src/lib/security-headers.ts`                                        | **Kein `Strict-Transport-Security`**. Erster Aufruf per `http://` bzw. SSL-Stripping bleibt möglich.                                                                                                                                                                                          | `max-age=31536000; includeSubDomains` für alle Antworten (ohne preload). ⚡                                                                                                                                         | S             |
| F-07 | Mittel       | 8     | `apps/web/package.json` (`nodemailer` 10.1.0)                                 | 3 moderate CVEs im Adressparser – präparierte Adressen können an eine andere Domain zustellen; Adressen kommen aus Registrierung und Einladungen.                                                                                                                                             | `nodemailer` 10.1.4. ⚡                                                                                                                                                                                             | S             |
| F-08 | Prüfen       | 2     | `board_document`, `board_version`, Kommentare, Volume `assets`                | K2-Inhalte (Boards, Kommentare, Bilder) liegen im Klartext. Begründung: Live-Sync (Yjs-Updates), KI, Export und MCP brauchen Klartext; Feldverschlüsselung würde den Sync-Server zum Schlüsselträger machen. Restrisiko: Hoster-Backups.                                                      | Bewusst so lassen, im TOM-Text nennen. Option: Dateien im Volume mit AES-256-GCM je Datei (DEK `files`). Volume-Verschlüsselung bei mittwald erfragen.                                                              | L (Dateien M) |
| F-09 | Prüfen       | 2     | `docs/DEPLOYMENT.md` §7                                                       | Backups nur über das mittwald-Projektbackup; ein geplanter `pg_dump` muss verschlüsselt abgelegt werden (er enthielte alle K2- und die verschlüsselten K3-Daten).                                                                                                                             | Beim Einrichten des Dumps: `pg_dump … \| age -r <public key> > dump.sql.age`, privater Schlüssel nur im Passwortmanager.                                                                                            | S             |
| F-10 | Prüfen       | 1     | `deploy/compose.mittwald.yml`                                                 | `postgres://…@db:5432` und `redis://redis:6379` ohne TLS. Kein Port nach außen veröffentlicht – gilt nur, wenn das Stack-Netz bei mittwald wirklich projektintern ist.                                                                                                                        | Bei mittwald bestätigen lassen bzw. dokumentieren. Redis-Dienst ist ungenutzt und könnte entfallen.                                                                                                                 | S             |
| F-11 | Niedrig      | 3/4   | Better Auth `generateId(24)` für Reset-Tokens                                 | Reset-Token ≈ 143 Bit (Standard verlangt 256 Bit). Praktisch ausreichend: gehasht, einmalig, 30 Min., Rate-Limit je IP und Adresse.                                                                                                                                                           | Akzeptieren und dokumentieren.                                                                                                                                                                                      | –             |
| F-12 | Niedrig      | 4     | `session.token`                                                               | Session-Token im Klartext in der DB (Better-Auth-Standard). Wer die DB liest, kann aktive Sitzungen übernehmen (Cookie ist zusätzlich signiert – ohne `AUTH_SECRET` reicht der DB-Wert allein nicht).                                                                                         | Akzeptieren; bei Better-Auth-Option für gehashte Sessions nachziehen.                                                                                                                                               | –             |
| F-13 | Niedrig      | 5     | Git-Historie                                                                  | gitleaks (153 Commits): 8 Treffer `generic-api-key`, alle geprüft – lokale `AUTH_SECRET`s in `docker-compose.yml`/`playwright.config.ts`, Test-Passwörter der E2E-Tests, Test-URLs. **Kein echtes Geheimnis, keine Rotation nötig.**                                                          | Fingerprints in `.gitleaksignore`. Empfehlung: gitleaks als CI-Job.                                                                                                                                                 | S             |
| F-14 | Niedrig      | 4/6   | `apps/web/src/lib/guest-id.ts:20`, `packages/db/src/queries/workspaces.ts:19` | Gast-Kennung mit `Byte % 36` (leichter Modulo-Bias); Slug-Suffix mit `Math.random` (kein Geheimnis, aber verbotenes Muster).                                                                                                                                                                  | `randomInt(36)` in beiden.                                                                                                                                                                                          | S             |
| F-15 | Niedrig      | 5     | `AUTH_SECRET`                                                                 | Weiterhin Root-Secret für Better-Auth-Cookies, OAuth-Client-Secrets, Share-Link-HMAC, Gast-Kennungen und Adress-Zähler (je mit eigenem Präfix getrennt). Ein Wechsel beendet alle Sitzungen und macht Share-Links, Gast-Kennungen und Secrets dynamisch registrierter OAuth-Clients ungültig. | Dokumentiert (SECURITY.md, Rotation). Feldverschlüsselung hängt nach dem Setzen von `ENCRYPTION_KEYS` und `migrate-secrets` nicht mehr daran.                                                                       | –             |
| F-16 | Niedrig      | 8     | `drizzle-kit` → `esbuild` ≤ 0.24.2, `eslint` → `minimatch` < 11.0.1           | Moderate Lücken in **reinen Entwicklungs-Abhängigkeiten** (Dev-Server bzw. Lint), nicht im Produktions-Image.                                                                                                                                                                                 | Mit dem nächsten regulären Update von drizzle-kit/eslint.                                                                                                                                                           | S             |
| F-17 | Prüfen       | 5/8   | mStudio, GitHub                                                               | Aus dem Repo nicht prüfbar: 2FA für mStudio und GitHub, SSH nur per Key, Sicherung von `AUTH_SECRET`/`ENCRYPTION_KEYS` im Passwortmanager mit klarer Zugriffsliste.                                                                                                                           | Im mStudio prüfen; Notfall-Abschnitt in DEPLOYMENT.md (wo liegt der Key, wer hat Zugriff).                                                                                                                          | S             |

### Bestätigte Positiva (keine Aktion)

- Zufall nur aus `randomBytes`/`randomUUID`/`getRandomValues`; `Math.random` nur noch für Konfetti-Positionen (`reactions.tsx`).
- Link-Tokens 256 Bit; Anmeldelink, Zurücksetzen, Registrierung, Einladung, API- und OAuth-Tokens nur als SHA-256.
- Signaturvergleiche nur mit `timingSafeEqual` (Sync-Ticket, Share-Link, Gast-Kennung); Share-Token wird vor
  jedem DB-Zugriff geprüft. Sync-Ticket: festes `alg`, 60 s, Einmal-`jti`, eigenes `SYNC_SECRET`.
- Rate-Limits je IP (Better Auth, `X-Forwarded-For` mit vertrauten Proxys) und je Adresse (HMAC der Adresse);
  Zurücksetzen widerruft alle Sitzungen; Sitzung wird nie aus dem Cookie-Cache für Berechtigungen gelesen.
- Better-Auth-Konto-Endpunkt `/update-user` gesperrt; Konten nur mit bestätigter Firmen-Adresse.
- SMTP: Port 465 implizit TLS, sonst `requireTLS` außer lokal; keine deaktivierte Zertifikatsprüfung im Code.
- Header: CSP mit Nonce + `strict-dynamic`, `frame-ancestors 'none'`, `object-src 'none'`,
  `upgrade-insecure-requests`, nosniff, Referrer-, Permissions- und COOP-Policy, `X-Frame-Options: DENY`.
- Cookies: Better Auth über HTTPS mit `__Secure-`-Präfix, HttpOnly, SameSite=Lax; Share-/Gast-/Sprach-Cookie
  HttpOnly, SameSite=Lax, Secure über HTTPS.
- MCP: Bearer nur aus dem Header, OAuth-Tokens an die Audience `MCP_RESOURCE` gebunden, PKCE, Clientnamen bereinigt.

---

## Priorisierte Fix-Reihenfolge

1. **F-01** Next 16.4.1 ⚡ Quick Win
2. **F-03, F-07** transitive Updates, nodemailer ⚡ Quick Win
3. **F-06** HSTS ⚡ Quick Win
4. **F-05** Google-Tokens nicht speichern ⚡ Quick Win
5. **F-02** zentrales Krypto-Modul, `ENCRYPTION_KEYS`, AAD, Migration
6. **F-04** Argon2id mit Rehash
7. **F-14, F-13** Härtungen
8. **F-09, F-10, F-17** Betrieb (Len/mittwald)

---

## TOM-Textbaustein „Technische Maßnahmen Verschlüsselung“ (Art. 32 DSGVO)

> Stand nach Ausrollen dieses Branches, Setzen von `ENCRYPTION_KEYS` und Lauf von `migrate-secrets`.
> Bis dahin die mit * markierten Sätze weglassen.

**Transport.** Alle Verbindungen zwischen Browser und wytboard (Website, App, Live-Verbindung zu Boards,
MCP-Schnittstelle) laufen ausschließlich über HTTPS bzw. WSS mit TLS. HTTP Strict Transport Security (1 Jahr,
inkl. Subdomains) ist aktiv. Anmelde-Cookies sind nur über HTTPS übertragbar, für Skripte nicht lesbar und gegen
seitenübergreifende Anfragen geschützt. E-Mails versendet wytboard nur über TLS-verschlüsselte SMTP-Verbindungen.
Anfragen an externe Dienste (KI-Anbieter, Google-Anmeldung, Reichweitenmessung) erfolgen über HTTPS mit
Zertifikatsprüfung.

**Speicherung.** Die Daten liegen in Rechenzentren in Deutschland (mittwald). Besonders schützenswerte
Zugangsdaten (die KI-API-Schlüssel der Workspaces) werden auf Anwendungsebene mit AES-256-GCM verschlüsselt, mit
eigenem Schlüssel pro Zweck, versioniertem Schlüsselbezeichner und Bindung an den jeweiligen Workspace*. Zugangs-
Tokens (Anmelde-, Registrierungs-, Rücksetz- und Einladungslinks, API- und OAuth-Tokens) werden nur als
kryptografischer Hash gespeichert; Teilen-Links sind signiert. Zugangs-Tokens von Google werden nach der Anmeldung
nicht gespeichert*. Board-Inhalte, Kommentare und hochgeladene Bilder werden für die gemeinsame Live-Bearbeitung
unverschlüsselt in der Datenbank bzw. im Dateisystem gespeichert und sind durch Zugriffskontrolle,
Mandantentrennung und die Sicherheitsmaßnahmen des Rechenzentrums geschützt.

**Passwörter.** Passwörter werden ausschließlich mit der speicherharten Hashfunktion Argon2id und individuellem
Salt gespeichert, nie im Klartext oder umkehrbar; ältere Hashes werden bei der nächsten Anmeldung umgestellt.
Anmeldeversuche, Registrierungen und Passwort-Zurücksetzungen sind pro Adresse und pro IP begrenzt. Links zum
Zurücksetzen gelten 30 Minuten und nur einmal; danach werden alle Sitzungen beendet.

**Schlüsselverwaltung.** Schlüssel und Zugangsdaten liegen nicht im Quellcode, sondern nur als geschützte
Umgebungsvariablen der Produktionsumgebung. Sie werden mit einem kryptografisch sicheren Zufallsgenerator erzeugt,
sind pro Umgebung und Projekt getrennt und versioniert, sodass ein Schlüsselwechsel ohne Datenverlust möglich ist*.
Eine Sicherung der Schlüssel liegt getrennt von den Datensicherungen in einem Passwortmanager mit beschränktem
Zugriff.

---

## Umsetzung (Branch `security/krypto-audit`)

| Finding                             | Status                                                              | Commit                          |
| ----------------------------------- | ------------------------------------------------------------------- | ------------------------------- |
| F-01 Next.js RCE/DoS                | gefixt (16.4.1)                                                     | `cb49d52`                       |
| F-03 body-parser, qs, fast-uri      | gefixt (pnpm-Overrides)                                             | `cb49d52`                       |
| F-07 nodemailer                     | gefixt (10.1.4)                                                     | `cb49d52`                       |
| F-06 HSTS                           | gefixt                                                              | `47028db`                       |
| F-02 KI-Schlüssel ohne AAD/keyId    | gefixt: Modul `f11d8ff`, Umstellung `fb43bcc`, Migration `8b9fa0a`  | `f11d8ff`, `fb43bcc`, `8b9fa0a` |
| F-04 scrypt → Argon2id              | gefixt, Rehash beim Login                                           | `d806418`                       |
| F-05 Google-Tokens                  | gefixt (neue nicht mehr gespeichert); Altbestand: `migrate-secrets` | `db203c9`, `8b9fa0a`            |
| F-14 Modulo-Bias, `Math.random`     | gefixt                                                              | `4c435bb`                       |
| F-13 gitleaks-Fehlalarme            | dokumentiert (`.gitleaksignore`), keine Rotation nötig              | `7442443`                       |
| F-08 K2-Inhalte im Klartext         | offen, bewusst (Begründung oben)                                    | –                               |
| F-09 verschlüsselter `pg_dump`      | offen – gibt es noch nicht, beim Einrichten mit `age`               | –                               |
| F-10 TLS im Stack-Netz              | offen – mittwald fragen                                             | –                               |
| F-11, F-12, F-15                    | akzeptiert, dokumentiert                                            | –                               |
| F-16 Dev-Abhängigkeiten             | offen (nur Entwicklung)                                             | –                               |
| F-17 mStudio/GitHub-2FA, Key-Backup | offen – nur Len                                                     | –                               |

**Prüfung lokal (Windows):** `pnpm lint` und `pnpm typecheck` grün; `pnpm test` grün bis auf
`apps/web/src/lib/assets.test.ts` („bleibt unterhalb von ASSETS_DIR“ – erwartet POSIX-Pfade, scheitert nur unter
Windows, unverändert gegenüber `main`); `test:db` 76/76; `next build` grün; Playwright 77/78 – rot nur
`registrierung.spec.ts` „Vorhandenes Konto …“ (Zeitfenster von 1 s beim Mail-Filter, auf `main` ebenso
wackelig). `migrate-secrets` gegen eine lokale Test-DB: Dry-Run, Apply, zweiter Lauf ohne Änderungen.

**Nach dem Merge (nur Len/Produktion):**

1. `ENCRYPTION_KEYS=k1:<openssl rand -base64 32>` in `deploy/.env` und im Passwortmanager, ausrollen.
   Ohne die Variable läuft alles mit dem Übergangs-Key `auth` weiter.
2. Datenbank-Backup, dann im web-Container `node /migrate/dist/migrate-secrets.js --dry-run`, danach
   `--apply --backup-done`.
3. Container-RAM prüfen: Argon2id braucht 64 MiB je gleichzeitiger Anmeldung (libuv-Pool: höchstens 4 parallel).
4. F-09, F-10, F-17 erledigen.
