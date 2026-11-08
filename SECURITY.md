# Sicherheit & Krypto-Policy – wytboard

## Sicherheitslücke melden

Bitte nicht öffentlich als Issue. Mail an die Adresse im Impressum (wytboard.com/impressum) mit Beschreibung,
betroffener URL und Schritten zum Nachstellen. Wir antworten innerhalb von 3 Werktagen.

## Algorithmen (verbindlich)

Ein Modul für alles: `@wytboard/shared/crypto` (`packages/shared/src/crypto.ts`, nur serverseitig), in der
Web-App gebunden über `apps/web/src/lib/crypto.ts`.

| Zweck                                                                    | Baustein                                                                                                         |
| ------------------------------------------------------------------------ | ---------------------------------------------------------------------------------------------------------------- |
| Symmetrische Verschlüsselung                                             | AES-256-GCM (`node:crypto`), 96-Bit-Nonce aus `randomBytes` je Vorgang, AAD = `v1:<keyId>:<tabelle.spalte:<id>>` |
| Ciphertext-Format                                                        | `v1:<keyId>:<base64url(nonce ‖ ciphertext ‖ tag)>` (Altformat `v1.<…>` nur lesen, bis migriert)                  |
| Schlüsselableitung                                                       | `hkdfSync("sha256")`, ein Daten-Key je Zweck (`fields`, `blind_index`) aus jedem Master-Key                      |
| Passwörter                                                               | Argon2id m=64 MiB, t=3, p=1 (`node:crypto`, PHC-Format); Altbestand scrypt (Better Auth), Rehash beim Login      |
| Tokens (Anmeldelink, Zurücksetzen, Registrierung, Einladung, API, OAuth) | ≥ 128 Bit aus CSPRNG (eigene: 256 Bit), in der DB nur SHA-256                                                    |
| Signaturen/Tickets                                                       | HMAC-SHA256, Vergleich nur mit `timingSafeEqual`                                                                 |
| Transport                                                                | TLS überall; HSTS 1 Jahr inkl. Subdomains; SMTP nur SMTPS/STARTTLS; WebSockets nur `wss://`                      |

Verboten: MD5/SHA-1 für Sicherheit, ECB/CBC ohne MAC, `createCipher`, feste IVs, `Math.random` für Zufall,
`crypto-js`, `===` auf Signaturen, deaktivierte Zertifikatsprüfung, eigene Krypto-Konstruktionen.

## Schlüssel & Secrets

| Variable                                                                     | Zweck                                                                                                                           |
| ---------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------- |
| `ENCRYPTION_KEYS`                                                            | Master-Keys der Feldverschlüsselung: `k2:<base64 32 Byte>,k1:<…>`, erster = aktiv                                               |
| `AUTH_SECRET`                                                                | Better-Auth-Sitzungen, OAuth-Client-Secrets, Share-Links, Gast-Kennungen; Übergangs-Key `auth`, solange `ENCRYPTION_KEYS` fehlt |
| `SYNC_SECRET`                                                                | Sync-Tickets (web und sync)                                                                                                     |
| `POSTGRES_PASSWORD`, `SMTP_PASSWORD`, `GOOGLE_CLIENT_SECRET`, `MATOMO_TOKEN` | Zugänge                                                                                                                         |

- Produktion nur in `deploy/.env` → Umgebungsvariablen im mittwald-Stack; nie im Repo (`.env*` gitignored,
  `.env.example` nur leer). Erzeugen mit `openssl rand -base64 32`.
- Getrennt pro Umgebung (lokal/E2E/Produktion) und pro Projekt – nie zwischen wytboard, emuchat, inhouseticket teilen.
- Sicherung der Keys im Passwortmanager, getrennt von Datenbank-Backups; Zugriff nur Betreiber.

## Rotation

**`ENCRYPTION_KEYS`:**

1. Neuen Key `kN` vorne eintragen, alte bleiben dahinter zum Entschlüsseln. Ausrollen.
2. Backup ziehen, dann im web-Container `node /migrate/dist/migrate-secrets.js --dry-run`, danach
   `--apply --backup-done`. Zweiter Dry-Run muss „0 würden neu verschlüsselt“ zeigen.
3. Alten Key entfernen, sobald keine Zeile ihn mehr nutzt.

**`AUTH_SECRET`:** erst wechseln, wenn `ENCRYPTION_KEYS` gesetzt und `migrate-secrets` gelaufen ist. Ein Wechsel
beendet alle Sitzungen und macht Share-Links, Gast-Kennungen und Secrets dynamisch registrierter OAuth-Clients
ungültig (Connectoren neu verbinden).

Bei Verdacht auf Leak: sofort rotieren, betroffene Tokens widerrufen, Vorfall dokumentieren (Art. 33 DSGVO prüfen).
