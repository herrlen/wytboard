# ADR-005: Registrierung mit Bestätigungslink

- **Status:** angenommen
- **Datum:** 2026-10-18
- **Entschieden von:** Len („Name, E-Mail und Passwort, mit einem Bestätigungslink danach, um sich
  damit zum ersten Mal anzumelden“)

## Kontext

Neue Personen sahen auf der Anmeldeseite nur „Anmeldelink senden“ und Google – dass der
Anmeldelink auch ein Konto anlegt, verstand niemand als Registrierung. Better Auths eigene
Registrierung (`/sign-up/email`) legt das Konto sofort an, mit unbestätigter Adresse; das wollten
wir nie (`disableSignUp`, Domain-Beitritt verlangt eine bestätigte Adresse, ADR-002).

Zwei Risiken bestimmen den Entwurf:

- **Nutzer-Aufzählung:** Die Seite darf nicht verraten, ob es zu einer Adresse ein Konto gibt.
- **Vorab-Anlegen fremder Konten (pre-account hijacking):** Wer die Adresse einer anderen Person
  mit eigenem Passwort registriert, darf nach deren Klick auf den Link kein Konto mit seinem
  Passwort besitzen.

## Entscheidungen

- **Erst bestätigen, dann Konto.** `/registrieren` speichert Name, Adresse und Passwort-Hash
  (Better Auths scrypt-Hasher) als offene Registrierung (`pending_registration`, Migration
  `0008_pending_registration`), Token nur als SHA-256-Hash, 24 Stunden gültig. Eine Zeile je
  Adresse; eine neue Registrierung ersetzt die alte (neues Token, neues Passwort, Zähler auf 0).
- **Bestätigung mit dem gewählten Passwort.** Die Seite `/registrieren/bestaetigen` zeigt beim
  Aufruf nur ein Formular (Link-Scanner der Mailprogramme lösen nichts aus); das Token steht im
  Fragment (`#token=…`) und erreicht keinen Server-Log. Erst das Absenden mit dem Passwort der
  Registrierung legt das Konto an. Wer eine fremde Adresse registriert, kennt den Link nicht; wer
  den Link hat (die echte Person), kennt das fremde Passwort nicht – das Konto entsteht so nie mit
  einem Passwort, das die Inhaberin der Adresse nicht selbst gewählt hat. Nach 5 falschen
  Passwörtern ist der Link gesperrt; das Einlösen löscht die Zeile atomar (einmal nutzbar).
- **Immer dieselbe Antwort.** Die Registrierung antwortet sofort „Schau in dein Postfach“; was
  passiert, entscheidet sich erst nach der Antwort (Next `after`). Neue Adresse → Bestätigungsmail.
  Vorhandenes Konto → Mail „Du hast schon ein Konto“ mit Links zur Anmeldung und zu „Passwort
  vergessen“, höchstens eine je Adresse in 15 Minuten. Mails in der Sprache der Person, die sich
  registriert.
- **Als Better-Auth-Plugin** (`apps/web/src/lib/registration-plugin.ts`, Endpunkte `/register` und
  `/register/confirm`): IP-Limits, Origin-/CSRF-Prüfung, Passwort-Hasher, Datenbank-Hooks
  (Kleinschreibung, Name) und Sitzungs-Cookie laufen wie bei Better Auths eigener Anmeldung. Das
  Konto entsteht über `internalAdapter.createUser` (`emailVerified: true`), `linkAccount`
  (Anbieter `credential` mit dem gespeicherten Hash) und `createSession`. `disableSignUp` bleibt.
- **Limits** in `TECH_LIMITS`: je IP 5 Registrierungen pro Minute, je Adresse 3 in 15 Minuten (wie
  die anderen Zähler als HMAC der Adresse), 10 Bestätigungsversuche je IP und Minute.
- **Inzwischen anders angelegt:** Hat jemand zur Adresse in der Zwischenzeit ein Konto über
  Anmeldelink, Google oder Einladung bekommen, legt die Bestätigung kein zweites Konto an und hängt
  kein Passwort an das vorhandene („Zu dieser Adresse gibt es inzwischen schon ein Konto“).
- **Aufräumen ohne Wartungsjob:** Abgelaufene Zeilen löscht jede Registrierung und jede
  Bestätigung mit. Einen Wartungsjob gibt es in der App noch nicht (Backlog).
- **Rücksprungziel** (`next`, z. B. eine Einladung) läuft durch Anmelde- und Registrierungsseite,
  Bestätigungslink und -seite, jedes Mal mit `safeNext` geprüft.
- **Kein Häkchen für AGB/Datenschutz.** Die App verlangt bisher nirgends eine Einwilligung, und es
  gibt keine AGB. Die Verarbeitung stützt sich auf Art. 6 Abs. 1 lit. b DSGVO; unter dem Formular
  steht ein Hinweis mit Link auf die Datenschutzerklärung (Informationspflicht, keine
  Einwilligung). AGB stehen im Backlog.

## Folgen

- Anmeldelink, Google, Einladungen, Share-Links, Betreiber-Übersicht und „Passwort festlegen“ für
  Konten ohne Passwort bleiben unverändert. Der Anmeldelink legt für unbekannte Adressen weiterhin
  ein Konto an (dann ohne Passwort → Pflichtseite „Passwort festlegen“).
- „Kostenlos starten“ auf der Marketing-Site führt jetzt zu `/registrieren`.
- Migration `0008_pending_registration` (rein additiv), keine neue Env. Nur der web-Container muss
  neu gebaut werden.

## Nachtrag 2026-10-19: Der Anmeldelink legt keine Konten mehr an

Entschieden von Len: Der Anmeldelink ist nur noch ein Weg, sich **anzumelden**. Bisher legte er für
eine unbekannte Adresse ein Konto ohne Passwort an – neben der Registrierung ein zweiter, schwer
verständlicher Weg zu einem Konto, und eine Adresse ließ sich so ohne Passwort „vorab“ anlegen.

- **Kein Konto, kein Link.** `magicLink({ disableSignUp: true })`: Selbst ein alter Link für eine
  inzwischen gelöschte Adresse legt nichts an (Better Auth leitet mit Fehler auf die Anmeldeseite).
- **Gleiche Antwort, andere Mail.** Die Anmeldeseite zeigt immer „Schau in dein Postfach … Gibt es
  zu der Adresse ein Konto, steht darin dein Anmeldelink“. Ob es ein Konto gibt, entscheidet sich
  erst nach der Antwort (`runAfterResponse`, `lib/magic-link-request.ts`): vorhandenes Konto →
  Anmeldelink wie bisher; sonst die Mail „Für diese Adresse gibt es noch kein wytboard-Konto“ mit
  dem Button „Jetzt registrieren“, höchstens eine je Adresse in 15 Minuten
  (`TECH_LIMITS.noAccountMailsPerEmail`, Zähler als HMAC der Adresse). Das IP- und Adress-Limit für
  `/sign-in/magic-link` gilt weiter davor.
- **Registrierungslink:** `/registrieren?next=…#email=…` – die Adresse steht im Fragment (erreicht
  keinen Server-Log, die Reichweitenmessung lässt Fragmente weg), das Formular füllt sie vor und
  entfernt das Fragment aus der Adresszeile. Das Rücksprungziel (z. B. eine Einladung) bleibt.
- **Unverändert:** Google legt weiter Konten an (bestätigte Adresse von Google, danach Pflichtseite
  „Passwort festlegen“). Einladungen: Wer noch kein Konto hat, registriert sich über „Registrieren“
  auf der Einladungsseite (oder über den Link aus der Hinweis-Mail) und kommt nach der Bestätigung
  zur Einladung zurück. Vorhandene Konten ohne Passwort (ältere Anmeldelink-Konten) melden sich wie
  bisher per Link an und legen dann ein Passwort fest. „Kostenlos starten“ führt zu `/registrieren`.
- Datenschutzerklärung (Abschnitt 3, „Anmeldung und Passwort“) ergänzt, Stand 19. Oktober 2026.
  Keine Migration, keine neue Env, nur der web-Container.

## Nachtrag 2026-10-19: AGB-Hinweis statt Häkchen

Mit den AGB (Entwurf, `/agb`) steht unter dem Registrierungsformular „Mit der Registrierung
akzeptierst du die AGB und bestätigst, dass du wytboard beruflich nutzt“ samt Link, weiterhin ohne
Häkchen (Einbeziehung durch deutlichen Hinweis vor dem Absenden, B2B). Ob das reicht und ob „Mit
Google anmelden“ denselben Hinweis braucht, ist Teil der anwaltlichen Prüfung (Backlog).
