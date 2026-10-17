# ADR-004: Sicherheitshärtung nach der Prüfung vom 17.10.2026

- **Status:** angenommen
- **Datum:** 2026-10-17
- **Entschieden von:** Len (Freigabe aller Befunde)

## Kontext

Die Sicherheitsprüfung vom 17.10. fand in wytboard einen hohen Befund (endgültiges Löschen
entfernte Bilder aktiver Boards), sieben mittlere (Rechte im Dashboard, offene Weiterleitung,
Sync-Server ohne Größen- und Nachrichtengrenze, Rollenänderungen bei offenen Sockets, fehlende
Security-Header, kein Speicher-Kontingent, Domain-Beitritt nur über eine lückenhafte Blockliste)
und mehrere niedrige. Einige Fixes verlangen Entscheidungen, die über eine Zeile Code hinausgehen.

## Entscheidungen

- **Dashboard-Rechte = Board-Rechte.** Umbenennen, Verschieben, Wiederherstellen: effektive
  Board-Rolle ab Editor und Workshop-Sperre wie auf dem Board (`canEditWhileLocked`). Papierkorb
  und endgültig Löschen: Board-Owner (Workspace-Owner/-Admin) **oder wer das Board angelegt hat**
  (`board.createdBy`), solange er es noch bearbeiten darf. Ohne die Ersteller-Ausnahme könnten
  normale Mitglieder ihre eigenen Boards nicht mehr aufräumen – eine eigene Board-Owner-Rolle für
  Ersteller gibt es nicht.
- **CSP mit Nonce statt `'unsafe-inline'` für Skripte.** Alle Seiten rendern ohnehin dynamisch
  (Sprach-Cookie im Root-Layout), die Nonce kostet also kein statisches Rendering. Der Proxy
  (`src/proxy.ts`) erzeugt sie je Anfrage; `'strict-dynamic'` erlaubt, was Nexts eigene Skripte
  nachladen. Styles bleiben `'unsafe-inline'` (React-`style`, Canvas-Overlay) – Skript-Injektion
  ist das größere Risiko. Die feste Header-Gruppe (nosniff, Referrer-Policy, Permissions-Policy,
  `X-Frame-Options`, COOP) steht in `next.config.ts`, damit sie auch statische Dateien trifft.
  Zod läuft im Browser ohne JIT, sonst meldet die CSP den eval-Test als Verstoß.
- **Sync-Server begrenzt selbst.** Größe des Stands als Schätzung (gemessen + angenommene
  Updates), genaues Nachmessen nur nahe der Grenze und höchstens je 1 MB Zuwachs – das Kodieren
  eines 20-MB-Stands bei jeder Nachricht wäre selbst ein DoS. Zu große Updates schließen die
  Verbindung (4413) statt still zu verschwinden, damit der Browser nicht weiter abweicht.
  Nachrichten-Budget je Verbindung im festen 10-s-Fenster, auch für Nachrichten vor der Prüfung.
- **Rolle kommt aus der Datenbank, nicht aus dem Ticket.** `hasAccess` liefert die effektive
  Rolle; beim Recheck gilt eine geänderte Rolle sofort serverseitig, der Browser lädt neu (4409),
  damit Oberfläche und Rechte passen. Ein DB-Fehler gilt nie als Zugang, schließt aber mit 1013
  (später neu verbinden) statt 4403, damit ein kurzer DB-Ausfall niemanden „aussperrt“.
- **Einmal-Tickets** über eine zufällige `jti`, gemerkt bis zum Ablauf (60 s) im Speicher des
  Sync-Servers. Reicht für einen Container; bei mehreren Instanzen nach Redis (Backlog). Das Ticket
  bleibt in der URL (Browser-WebSockets können keine Header setzen) – Backlog.
- **Speicher-Kontingent 2 GB je Workspace** für alle Pläne (Bilder + Versionen; Vorschaubilder
  und der aktuelle Stand zählen nicht). Bewusst ein technisches Limit gegen das Volllaufen der
  gemeinsamen Platte, kein Plan-Merkmal – das kommt mit dem Billing. Automatische Versionen fallen
  über dem Kontingent weg, der Stand selbst wird immer gespeichert.
- **Domain-Beitritt bleibt eine Blockliste**, jetzt als gepflegte Datei mit Länder-Varianten und
  Wegwerf-Diensten, plus bestätigte Adresse beim Freigeben und eine Mail an Owner/Admins bei jedem
  Beitritt. Echter Besitznachweis per DNS-TXT steht im Backlog.
- **Gast-Kennung vom Server:** signiertes Cookie `wyt_guest` (HMAC mit `AUTH_SECRET`, 30 Tage).
  Wer seine Cookies löscht, bekommt eine neue Kennung – das bleibt möglich, kostet aber jedes Mal
  ein erneutes Öffnen des Links.
- **Client-IP:** `X-Forwarded-For` von rechts, bekannte Proxys übersprungen (`TRUSTED_PROXIES`,
  Vorgabe private Netze). Annahme zu mittwald und Prüfweg in `docs/DEPLOYMENT.md`.
- **`COOKIE_DOMAIN` bleibt** vorerst `wytboard.com`; Risiko und Empfehlung in `DEPLOYMENT.md`.

## Folgen

- web und sync müssen beide neu erstellt werden; keine Migration.
- Neue optionale Env `TRUSTED_PROXIES` (web).
- Neue Schließcodes im Sync-Protokoll (4409, 4413, 4420, 1013), der Browser-Client kennt sie.
