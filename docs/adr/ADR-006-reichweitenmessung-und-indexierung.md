# ADR-006: Reichweitenmessung mit eigenem Matomo, Indexierungsregeln

- **Status:** angenommen
- **Datum:** 2026-10-18
- **Entschieden von:** Len (Plan freigegeben: Matomo wie inhouseticket, ein Funnel für Website und
  App, ohne Cookies und ohne Banner; Indexierung zum Livegang)

## Kontext

Sprint 7b: Wir wollen wissen, wie viele Besucher von wytboard.com sich registrieren und die App
nutzen (Funnel Website → Registrierung → Board → Zusammenarbeit), ohne Werbe-Tracking, ohne
Cookie-Banner und ohne fremde Dienste. Für inhouseticket läuft dafür schon ein eigenes Matomo
(`analytics.klatxt.de`, gleicher Betreiber, bei mittwald) hinter einem Proxy auf der eigenen
Domain. Gleichzeitig geht wytboard.com in Suchmaschinen (`SITE_INDEXABLE=true`); die App-Domain
darf nie im Index landen.

CLAUDE.md Regel 5 sagte „Kein Tracking ohne Consent“. Len hat für diese Messung ausdrücklich
entschieden (Regel 5 ist seit dem Nachtrag unten angepasst): ohne Cookies, ohne Speicherung im Browser, Do Not Track wird beachtet, kein Banner
(berechtigtes Interesse, Art. 6 Abs. 1 lit. f DSGVO). Die Datenschutzerklärung ist als ENTWURF
markiert und geht in die anwaltliche Prüfung – offen ist vor allem § 25 TDDDG, weil der Tracker
Browser-Merkmale (Auflösung, Client Hints) ausliest.

## Entscheidungen

### Messung

- **Eigenes Matomo, Site-ID 6, eine Site für beide Hosts.** Cookieloses Matomo fasst einen Besuch
  über einen täglich wechselnden Hash aus IP, Browser und Sprache zusammen – auf wytboard.com und
  app.wytboard.com gleich, damit ist der Übergang ein Besuch.
- **First-Party-Proxy:** Der Browser lädt `/stat.js` und schickt an `/stat` – auf beiden Hosts
  (Host-Routing lässt beide Pfade durch, der Proxy läuft an ihnen vorbei). `/stat` nimmt nur
  Parameter einer Allowlist (Seitenaufruf, Events; seit dem Nachtrag ohne Ladezeiten und
  Browser-Merkmale), höchstens 16 KB,
  120 Aufrufe je IP und Minute, und reicht nach der Antwort an `MATOMO_URL/matomo.php` weiter.
  `idsite`, `rec`, `token_auth` und die gekürzte IP (`cip`, IPv4 /16, IPv6 /48) setzt nur der
  Server; die Client-IP kommt wie bei der Anmeldung aus `X-Forwarded-For` mit `TRUSTED_PROXIES`.
- **Härtung (Nachtrag):** `disableCookies`, `disableBrowserFeatureDetection` (keine Auflösung,
  keine Plugin-Flags, keine Client Hints), `disablePerformanceTracking` (keine Ladezeiten),
  `setDoNotTrack`. Kein `enableLinkTracking`, kein `enableHeartBeatTimer`. Die Allowlist von
  `/stat` lässt Browser-Merkmale und Ladezeiten ebenfalls fallen.
- **Tracker eingecheckt:** `apps/web/public/stat.js` ist `matomo.js` aus dem offiziellen Release
  5.14.1, byte-gleich mit inhouseticket (SHA-256 in `docs/DEPLOYMENT.md`). Zur Laufzeit kommt kein
  Code vom Matomo-Server; die CSP bleibt bei `'self'` (das Skript wird vom eigenen Code mit Nonce
  eingefügt, `'strict-dynamic'`).
- **Aus, solange nicht alles gesetzt ist:** ohne `MATOMO_URL`, `MATOMO_SITE_ID` und `MATOMO_TOKEN`
  kein Tracker, `/stat` antwortet 404. Das Token gehört einem Matomo-Benutzer mit Schreibrecht nur
  auf Site 6, nie einem Superuser.
- **Ein Client-Modul** `apps/web/src/lib/analytics.ts` (`initMatomo`, `trackPage`, `trackEvent`),
  einmal im Root-Layout eingebunden (`components/analytics.tsx`, Routenwechsel über
  `usePathname`/`useSearchParams`). Die Adresse kommt aus `window.location` (im Browser `/b/x`,
  intern `/app/b/x`). Je Routenwechsel: `setReferrerUrl` (vorige Seite) → `setCustomUrl` →
  `setDocumentTitle` → `trackPageView`; dieselbe Adresse nie zweimal.
- **Normalisierung** (`lib/analytics-url.ts`, Unit-Tests): Board-IDs, Workspace-Kurznamen,
  Share- und Einladungstokens, UUIDs, Zahlen und tokenartige Segmente → `:id`; Fragmente und
  Query-Parameter fallen weg, auf der Website bleiben nur `utm_*`. Fremde Referrer nur mit Herkunft.
  Titel generisch: `host/Board`, `host/Workspace`, `host/Vorlage retro` – nie Namen.
- **Events nur für einzelne Aktionen**, nie aus Canvas-Interaktionen, Render- oder
  Pointer-Schleifen (E2E prüft: Zeichnen, Verschieben, Schwenken erzeugen keinen Aufruf):

  | Kategorie | Aktion | Name / Wert | Auslöser |
  | --- | --- | --- | --- |
  | Marketing | CTA Click | `header`, `hero`, `bottom`, `landing`, `vorlage` | Klick auf ein Element mit `data-cta` (nur Website) |
  | Account | Signup completed | – | Bestätigung der Registrierung erfolgreich |
  | Account | Login | `password` | Passwort-Anmeldung erfolgreich |
  | Board | Created | Vorlagen-Slug, `eigene-vorlage` oder `blank` | Anker `#neu=<art>` nach der Weiterleitung der Server Action |
  | Board | Shared | – | Share-Link erstellt |
  | Team | Member invited | Wert = Anzahl | Hinweis „Einladung verschickt“ nach der Server Action |
  | Collab | Session joined | `member` / `guest` | erste Live-Verbindung je geöffnetem Board (nicht beim Neuverbinden) |
  | Export | `png`, `svg`, `pdf`, `json` | – | Download erzeugt |

- **Nicht gezählt:** Anmeldung über Google und per Anmeldelink. Beide kommen über eine neue Seite
  (fremde Domain bzw. Mail, oft neuer Tab) zurück; erkennbar wäre das nur mit Speicher im Browser
  oder einem Marker in der Rücksprungadresse von Better Auth – beides wollten wir nicht. Die
  Registrierung über Google zählt deshalb auch nicht als „Signup completed“.
- **„Board angelegt“ über einen Anker:** Die Server Action leitet mit einer vollständigen
  Navigation weiter (Zustand im Arbeitsspeicher geht verloren). Sie hängt deshalb – nur wenn
  Matomo an ist – `#neu=<art>` an; der Anker erreicht keinen Server, das Modul zählt ihn einmal und
  entfernt ihn aus der Adresszeile. Erlaubt sind nur `[a-z0-9-]`, also nie ein Titel.

### Indexierung

- **App-Domain:** `X-Robots-Tag: noindex, nofollow` auf allen Antworten, die durch den Proxy laufen
  (Seiten, Share-Links `/s/…`, API, `/health`), dazu `robots.txt` und `sitemap.xml` (404) der
  App-Domain; Meta-Robots `noindex, nofollow` aus dem Root-Layout. `robots.txt` der App-Domain
  sperrt **nicht** (`Allow: /`) – sonst holt Google die Seiten nie und sieht das noindex nicht;
  gesperrte Adressen können trotzdem als „indexiert, obwohl blockiert“ auftauchen.
- **API auf jedem Host** noindex, `/stat` ebenso. Website-Seiten nie.
- **sync.wytboard.com:** Der Sync-Server setzt den Header auf alle HTTP-Antworten (`/health`, 404,
  abgelehntes Upgrade).
- **Website mit `SITE_INDEXABLE=true`:** `robots.txt` mit `Allow: /`, `Disallow: /app/` und
  `Sitemap: https://wytboard.com/sitemap.xml`; Meta-Robots `index, follow`. Die Sitemap enthält
  nur Marketing-Seiten und Vorlagen und wird nur auf der Website ausgeliefert (eigene Route statt
  `sitemap.ts`, damit die App-Domain 404 bekommt). Ohne den Schalter bleibt alles wie vorher
  (`Disallow: /`, noindex).
- **Kanonische Adressen** gab es schon für alle öffentlichen Seiten (Start, Vorlagen und
  Vorlagen-Details, SEO-Landingpages, Rechtstexte); `www` → ohne `www` und `wytboard.de` →
  `wytboard.com` erledigen die mittwald-Weiterleitungen (301, kein Code).

## Folgen

- Statische Dateien (`/_next/static`, Bilder, `stat.js`) laufen am Proxy vorbei und tragen kein
  `X-Robots-Tag` – sie sind keine Seiten.
- Die Referrer-Policy `strict-origin-when-cross-origin` schickt beim Wechsel von wytboard.com zur
  App nur die Herkunft; der erste App-Aufruf hat deshalb `https://wytboard.com/` als Referrer, nicht
  die genaue Seite. Für den Funnel reicht das (gleicher Besuch).
- Ein neues Event braucht: Eintrag in der Tabelle oben, Abschnitt 7 der Datenschutzerklärung und
  einen Test.
- Matomo selbst: Site 6 mit beiden Hosts als URLs anlegen, Löschung nach 12 Monaten für diese Site
  (Zusage der Datenschutzerklärung), siehe `docs/DEPLOYMENT.md`.

## Nachtrag 2026-10-18: kein Cookie-Banner, Widerspruch, Regel 5

Frage von Len: Braucht es mit cookielosem Matomo ein Cookie-Banner? Antwort nach Bestandsaufnahme
(`apps/web/e2e/speicher.spec.ts` durchläuft alle Website-Seiten laut Sitemap samt Vorlagen,
Anmeldung, Registrierung, Onboarding, Workspace mit Einstellungen, Mitgliedern, Papierkorb, Board
mit Live-Verbindung, Share-Link als Gast, Sprachwahl und den Google-Knopf; dazu Code-Suche nach
`document.cookie`, `localStorage`, `sessionStorage`, `indexedDB`, `cookies().set`, fremden
Skripten, Schriften und iframes): **nein.**

- **Im Browser landet nur technisch Notwendiges** (§ 25 Abs. 2 Nr. 2 TDDDG): Anmelde-Cookies von
  Better Auth (`session_token` 30 Tage, `session_data` 5 Minuten, `state` 5 Minuten nur bei Google),
  `wyt_share` (12 Stunden) und `wyt_guest` (30 Tage) für Gäste, `wytboard_lang` (1 Jahr, nur nach
  Klick), `wyt_optout` (400 Tage, nur nach Klick); im lokalen Speicher `wytboard.guestName` (nach
  Eingabe) und `wytboard.timerSound` (nach Klick). Kein sessionStorage, kein IndexedDB, kein
  Service Worker, keine Cache-API. Die Website setzt anonym gar nichts.
- **Keine fremden Hosts.** Schrift über `next/font` vom eigenen Server; der Google-Knopf ist ein
  eigener Knopf ohne Google-Skript – Google wird erst nach dem Klick aufgerufen (E2E prüft das).
- **Reichweitenmessung:** cookielos, ohne Speicher im Browser und ohne Geräte-Merkmale, auf
  berechtigtem Interesse (Art. 6 Abs. 1 lit. f DSGVO) mit Widerspruch statt Einwilligung.
- **Widerspruch an drei Stellen geprüft:** Schalter „Messung auf diesem Gerät deaktivieren/
  aktivieren“ in der Datenschutzerklärung (Abschnitt 7) setzt `wyt_optout=1` für die gemeinsame
  Domain (wie das Sprach-Cookie; nicht HttpOnly, damit der Client es lesen kann; 400 Tage, länger
  lässt Chrome nicht zu). Do Not Track und Global Privacy Control zählen genauso. (1) Das
  Root-Layout bindet den Tracker bei Cookie, `DNT: 1` oder `Sec-GPC: 1` gar nicht ein. (2)
  `lib/analytics.ts` prüft Cookie und `navigator.doNotTrack`/`globalPrivacyControl` vor dem Start
  und vor jedem Aufruf; nach der Rücknahme startet die Messung beim nächsten Seitenaufruf. (3)
  `/stat` antwortet bei Widerspruch 204 und reicht nichts weiter. Lokal (localhost und
  app.localhost) gilt das Cookie nur für den Host, auf dem es gesetzt wurde.
- **Datenschutzerklärung:** Abschnitt 7 (Härtung, Widerspruch mit Schalter), Abschnitt 8 mit
  vollständiger Tabelle (Name, Zweck, Laufzeit, Rechtsgrundlage) und Begründung, warum es kein
  Banner gibt. ENTWURF – anwaltlich prüfen. Offen für die Prüfung: ob § 25 Abs. 1 TDDDG trotzdem
  greift, weil der Tracker im Browser läuft und Adresse, Referrer und lokale Uhrzeit ausliest.
  Sieht die Prüfung das so, braucht die Messung eine Einwilligung (dann Banner oder Messung aus).
- **CLAUDE.md Regel 5** lautet jetzt: Reichweitenmessung nur cookielos mit eigenem Matomo auf
  berechtigtem Interesse und mit Widerspruch (Schalter, DNT, GPC); alles andere – Cookies oder
  Browser-Speicher, die nicht technisch notwendig sind, fremde Tracker, Pixel, eingebettete
  Dienste – nur mit Einwilligung. Neue Einträge im Browser gehören in die Tabelle der
  Datenschutzerklärung und in die Allowlist von `e2e/speicher.spec.ts`.
