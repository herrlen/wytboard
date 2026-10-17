# ADR-002: Beitritt über die Firmen-Domain, nur mit Bestätigung

- **Status:** angenommen
- **Datum:** 2026-10-17
- **Entschieden von:** Len

## Kontext

Bisher kam man nur per Einladung in einen bestehenden Workspace. Wer sich ohne Mitgliedschaft
anmeldete, landete im Onboarding und legte einen neuen Workspace an – auch wenn das eigene Team
schon in wytboard arbeitete. Es entstanden Doppel-Workspaces derselben Firma. inhouseticket löst
das mit einer Workspace-Domain und „automatisch beitreten“; wytboard übernimmt die Idee, aber
ohne stillen Beitritt.

## Entscheidung

- **Spalte `workspace.domain`** (optional, `UNIQUE`, Check auf Kleinschreibung, Migration
  `0006_workspace_domain`, rein additiv). Vorgabe: leer = aus.
- **Einschalten nur durch Owner/Admin** auf der Mitglieder-Seite: „Kollegen mit @firma.de dürfen
  beitreten“. Die Domain ist **immer die der eigenen Adresse** des Admins – niemand kann eine
  fremde Domain eintragen. Ist schon eine Domain gesetzt (z. B. von einem anderen Admin), bleibt
  sie beim Speichern unverändert. Ausschalten löscht sie; bestehende Mitglieder bleiben.
- **Keine Freemail-Domains** (`FREEMAIL_DOMAINS` in `packages/shared/src/email-domain.ts`, aus
  inhouseticket übernommen, Subdomains eingeschlossen). Sonst könnte jede Gmail-Adresse beitreten.
- **Eine Domain, ein Workspace:** Die Unique-Bedingung der Datenbank entscheidet, auch bei
  gleichzeitigen Anfragen; der zweite Workspace bekommt „gehört schon zu einem anderen Workspace“.
- **Beitritt nur nach Klick:** Ohne Mitgliedschaft zeigt das Onboarding zuerst „Dein Team
  arbeitet schon in „X“.“ mit „Beitreten“ und „Trotzdem eigenen Workspace anlegen“. Wer schon
  Workspaces hat, findet „Beitreten: X“ im Workspace-Umschalter. Kein stiller Beitritt beim
  Anmelden.
- **Serverseitig erneut geprüft:** Die Server Action verlangt Sitzung, Passwort (`requireUser`,
  wie die Einladungsseite) und eine bestätigte Adresse (`emailVerified` – Magic Link und Google
  zählen gleich, eine Passwort-Registrierung gibt es nicht). Die Datenbank prüft in derselben
  Transaktion (Workspace-Zeile gesperrt), dass der Workspace die Domain der Adresse noch
  beansprucht. Die Workspace-ID aus dem Formular allein reicht nie.
- **Rolle beim Beitritt: `member`** (wie die Vorgabe bei Einladungen). `guest` ist für Externe
  gedacht, `admin`/`owner` vergibt nur ein Admin.
- **Grenzen:** Eine Mitglieder-Grenze je Plan gibt es nicht (KONZEPT §3, `limits.ts`). Kommt eine
  dazu, gehört die Prüfung in `joinWorkspaceByDomain` und `acceptInvitation`.

## Folgen

- Kein Hinweis an Admins, wenn jemand über die Domain beitritt (Backlog).
- Nur eine Domain je Workspace; Firmen mit mehreren Domains brauchen weiter Einladungen (Backlog).
- Wer eine Adresse der Domain hat, kommt nach einem Klick hinein – Admins entscheiden das bewusst.
  Verlässt jemand die Firma, muss er weiter von Hand entfernt werden.
