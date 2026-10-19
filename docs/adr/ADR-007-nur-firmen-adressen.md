# ADR-007: Neue Konten nur mit Firmen-E-Mail-Adresse

- **Status:** angenommen
- **Datum:** 2026-10-19
- **Entschieden von:** Len („nur Firmen-E-Mail-Adressen wie bei inhouseticket“)

## Kontext

wytboard richtet sich nur an Unternehmen (AGB Ziffer 1), ließ aber jede Adresse zu – auch Gmail,
GMX oder Web.de. Die AGB-Prüfung hatte dazu eine offene Frage („nur Unternehmer, obwohl
Freemail-Adressen zugelassen sind“). inhouseticket lässt seit dem Start nur Firmen-Adressen zu.
Die gepflegte Freemail-Liste (`packages/shared/src/freemail-domains.ts`, rund 880 Domains samt
Länder-Varianten und Wegwerf-Diensten, ADR-002/ADR-004) gibt es schon für den Domain-Beitritt.

## Entscheidung

- **Neue Konten nur für Firmen-Adressen:** gültige Adresse, deren Domain (oder eine übergeordnete
  Domain) nicht auf der Freemail-Liste steht (`isCompanyEmail` in `@wytboard/shared`).
- **Überall serverseitig:**
  - **Datenbank-Hook** `databaseHooks.user.create.before` in `apps/web/src/lib/auth.ts` – die
    harte Grenze für jeden Weg, auf dem Better Auth ein Konto anlegt (Registrierung, Google, jeder
    künftige Weg). Abgelehnt wird mit `APIError` und Code `COMPANY_EMAIL_REQUIRED`.
  - **Registrierung** `/registrieren`: früh im Endpunkt `/register`, bevor eine Mail rausgeht. Die
    Antwort verrät nur, dass die Domain nicht zugelassen ist – nichts über vorhandene Konten.
  - **Google:** Ein Google-Konto mit Freemail-Adresse (z. B. @gmail.com) scheitert am Hook; Better
    Auth leitet auf `/login?error=COMPANY_EMAIL_REQUIRED` (der Knopf setzt `errorCallbackURL`), die
    Seite zeigt die Meldung. Google-Workspace-Konten mit Firmen-Domain gehen wie bisher.
  - **Anmeldelink:** legt ohnehin keine Konten an (ADR-005, Nachtrag).
  - **Einladungen:** Enthält die Eingabe Freemail-Adressen, wird die ganze Eingabe abgelehnt und die
    Adressen werden genannt – niemand bekommt eine halbe Einladungsrunde.
- **Ausnahmen nur per Env:** `SUPERADMIN_EMAILS` (Len nutzt eine Gmail-Adresse) und die neue
  optionale `TESTER_EMAILS` (kommagetrennt, Test-Konten ohne Betreiber-Rechte), geprüft in
  `apps/web/src/lib/company-email.ts`. Nie im Code.
- **Bestehende Konten bleiben nutzbar.** Geprüft wird nur beim Anlegen eines Kontos bzw. einer
  Einladung. Wer schon ein Konto mit Freemail-Adresse hat, meldet sich weiter an (Passwort,
  Anmeldelink, Google), bleibt Mitglied und kann Einladungen von früher annehmen. Kein Sperren,
  kein Hinweis-Banner – das wäre eine eigene Entscheidung (Backlog).
- **Meldung** DE/EN: „Bitte nutze deine Firmen-E-Mail-Adresse. …“ (`auth.companyEmailRequired`),
  bei Einladungen `members.freemail`. Das Feld der Registrierung heißt „Firmen-E-Mail-Adresse“.
- **Client:** keine Vorprüfung im Browser – die Liste (rund 880 Einträge) gehört nicht ins Bundle,
  und die Ausnahmen kennt nur der Server.

## Folgen

- AGB Ziffer 1 nennt die geschäftliche Adresse; die offene Prüffrage dazu ist entfallen.
  Datenschutzerklärung (Registrierung) ergänzt.
- Eine Firmen-Adresse ist kein Besitznachweis der Firma – die Liste bleibt eine Blockliste
  (fehlende Anbieter → `freemail-domains.ts` ergänzen). Wer eine eigene Domain betreibt, ist
  „Firma“. Das reicht für die Abgrenzung zu Verbrauchern, nicht für mehr.
- Keine Migration. Neue optionale Env `TESTER_EMAILS` (nur web). Nur der web-Container.
