# ADR-003: Betreiber-Übersicht /admin mit Sperren und Löschen

- **Status:** angenommen
- **Datum:** 2026-10-17
- **Entschieden von:** Len

## Kontext

Als Betreiber (Len Messerschmidt e.K.) fehlte ein Überblick, wer wytboard nutzt, und ein Weg,
einen Workspace bei Missbrauch oder auf Wunsch des Kunden zu sperren oder zu löschen – bisher nur
per SQL. inhouseticket hat dafür `/admin`; wytboard übernimmt den Aufbau.

## Entscheidung

- **Zugang nur über `SUPERADMIN_EMAILS`** (Env des web-Containers, kommagetrennt, beim Start
  kleingeschrieben und als E-Mail geprüft; leer = niemand). Nie Adressen im Code.
- **`requireSuperadmin()`** (`apps/web/src/lib/superadmin.ts`): ohne Sitzung, mit unbestätigter
  Adresse oder fremder Adresse **404** – auch für Abgemeldete, keine Weiterleitung zum Login, damit
  `/admin` sich nicht verrät. Danach die übliche Passwort-Pflicht. Jede Server Action prüft erneut.
- **Route** `app.wytboard.com/admin` (intern `/app/admin`). App-Domain ist per robots.txt komplett
  gesperrt, alle App-Seiten `noindex`, die Sitemap enthält nur Marketing-Seiten.
- **Einzige Ausnahme von der Mandantentrennung:** `packages/db/src/queries/admin.ts` liest
  workspace-übergreifend – **nur Kennzahlen und Owner-Kontakt** (Name, Slug, Domain, Plan,
  Mitglieder, offene Einladungen, Boards, Papierkorb, Bytes der Assets, KI-Aktionen im Monat,
  letzte Änderung, Anlage, Sperre). Nie Board-Titel, Inhalte, Kommentare, Dateien oder Pfade
  (DB-Test prüft die Spalten). Aufruf nur nach `requireSuperadmin()`.
- **Sperren:** Spalte `workspace.locked_at` (Migration `0007_workspace_locked`, rein additiv).
  Anders als inhouseticket (dort 404) sehen Mitglieder eine eindeutige Seite „Workspace gesperrt“
  (`/gesperrt/<slug>`), damit sie nicht an einen Fehler glauben. Durchgesetzt an jeder Stelle:
  - `requireMember` (alle Workspace-Seiten, Board-Seite, Server Actions) → Weiterleitung auf die
    Hinweisseite
  - `workspaceAccess`/`boardAccess` (alle `/api/boards/*`, `/api/assets/*`, Sync-Ticket) → 403
    `workspace_locked`
  - `findShareLink` (Share-Seite, Gast-Sitzung, Gast-Bilder und -Ticket) → Link gilt als ungültig
  - Sync-Server `hasAccess` → keine neue Verbindung, offene fliegen bei der nächsten
    Prüfung (`syncRecheckIntervalMs`) raus
  - Domain-Beitritt (ADR-002) bietet gesperrte Workspaces nicht an
  Entsperren setzt `locked_at` auf null, alles geht wie vorher.
- **Löschen:** nur mit exakt eingetipptem Slug. `DELETE FROM workspace` – alle Tabellen hängen
  per Fremdschlüssel mit Cascade daran (Mitglieder, Einladungen, Ordner, Boards samt Dokumenten,
  Versionen, Kommentaren, Assets, Share-Links, Favoriten, KI-Verbrauch). Die Dateien unter
  `ASSETS_DIR/<workspaceId>/` (Bilder, Vorschaubilder) löscht die Action danach mit. Konten der
  Mitglieder bleiben (sie können andere Workspaces haben). Log-Zeile `superadmin: delete` nur mit
  IDs (Betreiber, Workspace), ebenso `lock`/`unlock`.

## Folgen

- Der Betreiber sieht Owner-Name und -Adresse aller Workspaces – Hinweis für die
  Datenschutzerklärung (Backlog, Len).
- Bilder, die ein Browser schon zwischengespeichert hat (`private, immutable`), bleiben dort bis
  zum Ablauf sichtbar; neu geladen wird nichts mehr.
- Ein laufender Sync-Raum speichert beim Schließen noch einmal – nur den Stand, den die
  Verbindungen bis zur Sperre geschickt haben.
- Kein Sperrgrund, keine Mail an den Owner, keine Seitenaufruf-Statistik (Backlog).
