import type { Metadata } from "next";
import Link from "next/link";
import { cookies } from "next/headers";
import { LegalPage } from "@/components/marketing/legal-page";
import { TrackingOptOutToggle } from "@/components/marketing/tracking-optout-toggle";
import { env } from "@/lib/env";
import { localeCookieDomain } from "@/lib/locale-cookie";
import { OPERATOR } from "@/lib/operator";
import { OPTOUT_COOKIE } from "@/lib/tracking-optout";

export const metadata: Metadata = {
  title: "Datenschutz",
  alternates: { canonical: "/datenschutz" },
};

// Beschreibt, was die Anwendung tatsächlich tut (Stand 2026-10-19: Registrierung mit
// Bestätigungslink (ADR-005), Anmeldelink nur für vorhandene Konten, Passwort, Zurücksetzen,
// Anmeldelink für Konten ohne Passwort, Zähler je Adresse, Google, Sprach-Cookie, Gast-Cookie,
// Domain-Beitritt (ADR-002), Betreiber-Übersicht (ADR-003), Härtung (ADR-004), Matomo ohne
// Cookies mit Widerspruchs-Schalter (ADR-006), nur Firmen-Adressen (ADR-007), MCP (ADR-008)). Aufbau nach inhouseticket, für wytboard neu
// geschrieben – noch NICHT anwaltlich geprüft. Bei neuen Funktionen mitziehen; die Tabelle in
// Abschnitt 8 entspricht der Bestandsaufnahme in e2e/speicher.spec.ts (neuer Eintrag → beides).
// ENTWURF – anwaltlich prüfen: Abschnitt 2, 7 (Matomo) und 8 (Cookie-Tabelle, kein Banner).
// Offene Fragen für die Prüfung: Reicht Art. 6 Abs. 1 lit. f DSGVO mit Widerspruch statt
// Einwilligung? Greift § 25 Abs. 1 TDDDG trotzdem, weil der Tracker im Browser läuft und Adresse,
// Referrer und lokale Uhrzeit ausliest (Auflösung, Plugins, Client Hints und Ladezeiten sind aus)?
export default async function DatenschutzPage() {
  const mail = <a href={`mailto:${OPERATOR.email}`}>{OPERATOR.email}</a>;
  const optedOut = (await cookies()).get(OPTOUT_COOKIE)?.value === "1";
  // Wie Anmelde- und Sprach-Cookie: für wytboard.com und app.wytboard.com
  const cookieDomain = env.COOKIE_DOMAIN || localeCookieDomain(env.APP_URL, env.MARKETING_URL);
  const secure = new URL(env.APP_URL).protocol === "https:";
  return (
    <LegalPage>
      <h1>Datenschutzerklärung</h1>
      <p className="text-sm text-text-muted">Stand: 19. Oktober 2026</p>

      <h2>1. Verantwortlicher</h2>
      <p>
        {OPERATOR.name}, {OPERATOR.street}, {OPERATOR.city}, {OPERATOR.country}. Inhaber:{" "}
        {OPERATOR.owner}. E-Mail: {mail}
      </p>

      <h2>2. Worum es geht</h2>
      <p>
        wytboard ist ein Online-Whiteboard, auf dem Teams gemeinsam und live an Boards arbeiten. Wir
        verarbeiten nur die Daten, die für Anmeldung, Zusammenarbeit und einen sicheren Betrieb
        nötig sind. Es gibt keine Werbung und kein Tracking über Websites hinweg. Für die
        Reichweitenmessung (Abschnitt 7) setzen wir keine Cookies und speichern nichts im Browser;
        nur wenn du ihr widersprichst, merken wir uns das in einem Cookie. Ein Cookie-Banner gibt es
        deshalb nicht (Abschnitt 8).
      </p>

      <h2>3. Welche Daten wir verarbeiten</h2>
      <ul>
        <li>
          <strong>Konto:</strong> E-Mail-Adresse, Name (bei der Registrierung angegeben, sonst aus
          der E-Mail-Adresse vorgeschlagen, änderbar), Mitgliedschaften und Rollen in Workspaces.
        </li>
        <li>
          <strong>Registrierung:</strong> Konten gibt es nur für geschäftliche E-Mail-Adressen.
          Gehört die Domain der Adresse zu einem Freemail-Anbieter (z. B. Gmail, GMX, Web.de),
          lehnen wir die Registrierung sofort ab und speichern nichts – auch bei der Anmeldung über
          Google und bei Einladungen. Registrierst du dich mit Name, E-Mail-Adresse und Passwort,
          legen wir noch kein Konto an. Wir speichern diese Angaben zunächst als offene
          Registrierung – das Passwort nur als Hash (Argon2id mit zufälligem Salt) – zusammen mit
          einem einmal nutzbaren Code, ebenfalls nur als Hash, und schicken dir einen
          Bestätigungslink. Erst wenn du den Link öffnest und dort dein Passwort noch einmal
          eingibst, entsteht das Konto; die offene Registrierung löschen wir dann. Der Link gilt 24
          Stunden; nach fünf falschen Passwörtern ist er gesperrt. Registrierst du dich erneut,
          ersetzt die neue Registrierung die alte. Nicht bestätigte Registrierungen verfallen nach
          24 Stunden; abgelaufene Einträge löschen wir automatisch bei der nächsten Registrierung
          oder Bestätigung. Gibt es zu der Adresse schon ein Konto, legen wir nichts an, sondern
          schicken an diese Adresse einen Hinweis mit Links zur Anmeldung und zum Zurücksetzen des
          Passworts (höchstens einmal je 15 Minuten). Die Registrierungsseite antwortet in allen
          Fällen gleich.
        </li>
        <li>
          <strong>Anmeldung und Passwort:</strong> Jedes Konto hat ein Passwort. Wir speichern davon
          nur einen Hash (Verfahren Argon2id mit zufälligem Salt), nie das Passwort selbst.
          Alternativ ist die Anmeldung per Link an deine E-Mail-Adresse möglich; dafür speichern wir
          einen einmal nutzbaren Code nur als Hash, der nach 15 Minuten abläuft. Wer sich ohne
          Passwort anmeldet, legt danach eines fest. Der Anmeldelink legt kein Konto an: Gibt es zu
          der Adresse noch keins, schicken wir statt des Links einen Hinweis mit einem Link zur
          Registrierung (höchstens einmal je 15 Minuten). Die Anmeldeseite antwortet in beiden
          Fällen gleich.
        </li>
        <li>
          <strong>Passwort zurücksetzen:</strong> Den Link dazu schicken wir nur auf Anforderung
          („Passwort vergessen“ oder in den Einstellungen). Er gilt 30 Minuten und einmal; den Code
          speichern wir nur als Hash. Nach dem Zurücksetzen sind alle Sitzungen beendet.
        </li>
        <li>
          <strong>Anmeldeversuch ohne Passwort:</strong> Versucht jemand, sich mit einem Passwort
          bei einem Konto anzumelden, das noch keins hat, schicken wir an dessen E-Mail-Adresse
          einen Anmeldelink zum Festlegen eines Passworts – höchstens einmal je 15 Minuten. Die
          Anmeldeseite antwortet dabei genauso wie bei einem falschen Passwort.
        </li>
        <li>
          <strong>Anmeldung über Google:</strong> Meldest du dich über Google an, übermittelt uns
          Google deine E-Mail-Adresse, deinen Namen und die Adresse deines Profilbilds. Dazu
          speichern wir die Kennung deines Google-Kontos; die Token, die Google bei der Anmeldung
          ausstellt, nutzen wir nur für diese Anmeldung und speichern sie nicht. Auf weitere Daten
          deines Google-Kontos greifen wir auf diesem Weg nicht zu. Anbieter ist die Google Ireland
          Limited; sie kann Daten an ihre Muttergesellschaft Google LLC in den USA übermitteln,
          gestützt auf den EU-US Data Privacy Framework und die Standardvertragsklauseln. Ob du
          diesen Weg nutzt, entscheidest du – Passwort und Anmeldelink funktionieren ohne ihn. Auch
          nach einer Anmeldung über Google legst du ein Passwort fest.
        </li>
        <li>
          <strong>Sitzungen:</strong> Für eine aktive Anmeldung speichern wir eine Sitzung mit
          IP-Adresse und Browser-Kennung (User-Agent), um Missbrauch erkennen zu können. Sitzungen
          laufen nach 30 Tagen ab.
        </li>
        <li>
          <strong>Einladungen:</strong> E-Mail-Adresse der eingeladenen Person, wer eingeladen hat,
          Gültigkeit 7 Tage.
        </li>
        <li>
          <strong>Beitritt über die Firmen-Domain:</strong> Schaltet ein Owner oder Admin eines
          Workspaces ihn ein, speichern wir am Workspace die Domain seiner eigenen E-Mail-Adresse
          (z. B. firma.de; Freemail-Anbieter sind ausgeschlossen). Wer sich mit einer bestätigten
          Adresse dieser Domain anmeldet, sieht den Namen des Workspaces und kann per Klick als
          Mitglied beitreten – nie automatisch. Owner und Admins des Workspaces bekommen dann eine
          E-Mail mit Name und E-Mail-Adresse der neuen Person. Schaltet ein Admin den Beitritt aus,
          löschen wir die Domain; bestehende Mitglieder bleiben.
        </li>
        <li>
          <strong>Boards:</strong> alle Inhalte, die ihr anlegt (Stickies, Texte, Formen, Pfeile,
          Zeichnungen, Frames, hochgeladene Bilder), Vorschaubilder, gespeicherte Versionen und
          eigene Vorlagen. Bei Stickies speichern wir, wer sie angelegt hat (nur als interne
          Kennung).
        </li>
        <li>
          <strong>Live-Zusammenarbeit:</strong> Während ihr gemeinsam auf einem Board seid, sehen
          die anderen euren Namen, eine Farbe, die Position eures Mauszeigers und eure Auswahl.
          Diese Angaben werden nur weitergereicht, nicht gespeichert.
        </li>
        <li>
          <strong>Gäste über Share-Links:</strong> Wer ein Board über einen Link ohne Konto öffnet,
          gibt einen Anzeigenamen ein. Er wird nur im Browser des Gastes gespeichert. Schreibt ein
          Gast einen Kommentar, speichern wir den Namen beim Kommentar.
        </li>
        <li>
          <strong>Kommentare und Erwähnungen:</strong> Kommentare samt Verfasser; wer mit @Name
          erwähnt wird, bekommt eine E-Mail mit einem Auszug und einem Link zum Board.
        </li>
        <li>
          <strong>KI (wytAI):</strong> Nur wenn ein Workspace sie eingeschaltet hat – siehe
          Abschnitt 5.
        </li>
      </ul>

      <h2>4. Zwecke und Rechtsgrundlagen</h2>
      <ul>
        <li>
          Bereitstellung des Dienstes und der Zusammenarbeit: Art. 6 Abs. 1 lit. b DSGVO (Vertrag
          bzw. Nutzungsverhältnis).
        </li>
        <li>
          Sicherheit: Art. 6 Abs. 1 lit. f DSGVO, unser berechtigtes Interesse an einem sicheren
          Betrieb. Dazu gehören die Sitzungsdaten und Begrenzungen: Anfragen zählen wir je
          IP-Adresse, Anmeldeversuche und Mails je E-Mail-Adresse – diese nur pseudonymisiert als
          HMAC (ein mit einem geheimen Schlüssel gebildeter Hash der Adresse). Diese Zähler liegen
          nur im Arbeitsspeicher und verfallen spätestens nach 15 Minuten. Weitere Grenzen, etwa für
          Uploads, Kommentare, Einladungen und KI-Anfragen, zählen nur interne Kennungen von
          Personen, Gästen oder Workspaces, ebenfalls nur im Arbeitsspeicher, und verfallen
          spätestens nach einem Tag. Je Workspace gilt ein Speicher-Kontingent von 2 GB für Bilder
          und Versionen; dafür summieren wir die Dateigrößen. Betriebsmeldungen (Logs) unserer
          Anwendung enthalten nur interne Kennungen und Anzahlen – keine E-Mail-Adressen,
          Passwörter, Tokens oder Board-Inhalte.
        </li>
        <li>
          Registrierung und Bestätigungslink, Anmeldung mit Passwort oder über Google sowie Versand
          von Anmeldelinks, Links zum Zurücksetzen des Passworts, Einladungen und Erwähnungen per
          E-Mail: Art. 6 Abs. 1 lit. b DSGVO (Anbahnung und Durchführung des Nutzungsverhältnisses).
          Der Hinweis an eine Adresse, die schon ein Konto hat, und der Hinweis „noch kein Konto“
          nach einem angeforderten Anmeldelink: Art. 6 Abs. 1 lit. f DSGVO, das berechtigte
          Interesse, die Inhaber der Adresse über Registrierungs- bzw. Anmeldeversuche zu
          informieren, ohne Dritten zu verraten, ob es ein Konto gibt.
        </li>
        <li>
          Beitritt über die Firmen-Domain und die Mail darüber an Owner und Admins: Art. 6 Abs. 1
          lit. b DSGVO sowie lit. f DSGVO, das berechtigte Interesse des Workspaces, zu erfahren,
          wer beigetreten ist.
        </li>
        <li>Verwaltung des Dienstes durch den Betreiber: siehe Abschnitt 6.</li>
        <li>Reichweitenmessung: siehe Abschnitt 7.</li>
      </ul>
      <p>
        Für die Inhalte, die ein Unternehmen oder Team in seinem Workspace anlegt, ist der jeweilige
        Workspace-Inhaber verantwortlich; wir verarbeiten sie in dessen Auftrag (Art. 28 DSGVO). Es
        gilt unser <Link href="/avv">Auftragsverarbeitungsvertrag</Link> (Bestandteil der{" "}
        <Link href="/agb">AGB</Link>).
      </p>

      <h2>5. KI-Funktionen (wytAI) und Claude über den MCP-Server</h2>
      <p>
        Die KI-Funktionen sind ausgeschaltet, bis ein Admin eines Workspaces sie einschaltet und
        einen eigenen API-Schlüssel des Anbieters Anthropic hinterlegt. Erst dann können Mitglieder
        mit Bearbeiten-Recht sie nutzen; Gäste über Share-Links nicht. Bei einer Anfrage übertragen
        wir nur den eingegebenen Text und die Texte der ausgewählten Formen an Anthropic PBC (USA),
        die die Anfrage mit dem Modell Claude beantwortet – keine Namen, E-Mail-Adressen,
        Autor-Angaben oder Bilder. Die Nutzung erfolgt über das Anthropic-Konto des Workspaces und
        nach dessen Bedingungen mit Anthropic; über den Einsatz entscheidet der Workspace-Inhaber.
        Den API-Schlüssel speichern wir verschlüsselt. Wir zählen je Workspace und Monat, wie oft
        die KI genutzt wurde.
      </p>

      <p>
        <strong>Claude über den MCP-Server:</strong> Workspaces können ein eigenes Claude
        (claude.ai, Claude Desktop, Claude Code von Anthropic) mit wytboard verbinden – über eine
        Anmeldung mit Zustimmung oder ein API-Token, das ein Admin anlegt. Claude liest und schreibt
        dann Boards des gewählten Workspaces mit den Rechten der verbundenen Person; was Claude
        abruft, geht an das Konto des Workspaces bei Anthropic und wird dort nach dessen Vertrag mit
        Anthropic verarbeitet. wytboard ruft dabei selbst keine KI auf. Wir speichern dazu die
        verbundene App (Name und Weiterleitungsadresse, wie sie die App bei der Anmeldung angibt),
        die gewählte Zustimmung und den Workspace, die ausgestellten Tokens nur als Hash mit Ablauf,
        bei API-Tokens Name, Ablauf und den Zeitpunkt der letzten Nutzung. Je Zugriff protokollieren
        wir Werkzeug, Workspace, Token-Kennung, Erfolg und Dauer – keine Inhalte, Namen oder
        Adressen. Trennen bzw. Widerrufen unter „Claude“ löscht Zustimmung und Tokens bzw. sperrt
        das Token sofort. Rechtsgrundlage ist Art. 6 Abs. 1 lit. b DSGVO; für Inhalte der Boards
        gilt der Auftragsverarbeitungsvertrag.
      </p>

      <h2>6. Verwaltung durch den Betreiber</h2>
      <p>
        Damit wir den Dienst verwalten, Missbrauch verhindern und Workspaces bei Missbrauch oder auf
        Wunsch des Kunden sperren oder löschen können, sehen wir als Betreiber ({OPERATOR.name}) in
        einer internen Übersicht je Workspace: Name und Kurzname, gegebenenfalls die Domain für den
        Beitritt, den Tarif, Name und E-Mail-Adresse des Owners sowie Kennzahlen – Anzahl der
        Mitglieder und offenen Einladungen, Anzahl der Boards (auch im Papierkorb), belegten
        Speicher, Umfang der KI-Nutzung im laufenden Monat, Zeitpunkt der letzten Änderung,
        Anlagedatum und ob der Workspace gesperrt ist. Dazu kommen Gesamtzahlen (Workspaces,
        Personen, Boards, in den letzten 7 Tagen aktive Personen). Board-Titel, Inhalte, Kommentare
        und Dateien sehen wir dort nie. Zugang hat nur der Betreiber. Ist ein Workspace gesperrt,
        sehen seine Mitglieder einen Hinweis statt der Boards, und seine Share-Links gelten nicht;
        Entsperren stellt alles wieder her. Löschen wir einen Workspace, entfernen wir alle seine
        Inhalte (Boards, Versionen, Kommentare, Bilder, Share-Links, Einladungen); die Konten der
        Mitglieder bleiben bestehen. Sperren und Löschen protokollieren wir nur mit internen
        Kennungen. Rechtsgrundlage: Art. 6 Abs. 1 lit. b DSGVO (Nutzungsverhältnis) und lit. f DSGVO
        (unser berechtigtes Interesse an einem sicheren, missbrauchsfreien Betrieb).
      </p>

      {/* ENTWURF – anwaltlich prüfen (ADR-006) */}
      <h2>7. Reichweitenmessung mit Matomo</h2>
      <p>
        Um zu verstehen, wie unsere Website und die App genutzt werden, und beide zu verbessern,
        setzen wir die Open-Source-Software Matomo ein. Matomo läuft auf unserem eigenen Server
        (analytics.klatxt.de), ebenfalls bei der Mittwald CM Service GmbH &amp; Co. KG in
        Deutschland (Abschnitt 9); die Daten gehen an keine Dritten. Wir messen auf wytboard.com und
        app.wytboard.com in einer gemeinsamen Auswertung, damit wir sehen, wie viele Besucher der
        Website sich registrieren und die App nutzen.
      </p>
      <ul>
        <li>
          <strong>Ohne Cookies und ohne Geräte-Merkmale:</strong> Matomo setzt keine Cookies und
          legt nichts im Browser ab. Den Tracker haben wir so eingestellt, dass er keine
          Browser-Merkmale ausliest – keine Bildschirmauflösung, keine Plugins, keine erweiterten
          Browser-Angaben (Client Hints) – und keine Ladezeiten misst. Klicks auf Links und die
          Verweildauer erfasst er nicht gesondert. Aufrufe desselben Besuchs fasst Matomo über einen
          Hash aus gekürzter IP-Adresse, Browser-Kennung und Spracheinstellung zusammen, der täglich
          wechselt – über mehrere Tage erkennt Matomo dich nicht wieder.
        </li>
        <li>
          <strong>Gekürzte IP-Adresse:</strong> Dein Browser schickt die Messdaten nur an unseren
          eigenen Server (Adresse <code>/stat</code>), der sie an Matomo weiterreicht. Vorher kürzen
          wir die IP-Adresse (IPv4 auf die ersten zwei, IPv6 auf die ersten sechs Bytes); die
          vollständige Adresse erreicht Matomo nie. Unser Server reicht nur fest vorgegebene Angaben
          weiter (Seitenaufruf und Aktionen) und verwirft alles andere.
        </li>
        <li>
          <strong>Vereinheitlichte Adressen und Titel:</strong> Vor dem Senden ersetzen wir in der
          Adresse Kennungen von Boards, Workspaces, Share- und Einladungslinks durch einen
          Platzhalter und entfernen alle Parameter und Anker (z. B. Tokens, E-Mail-Adressen,
          Ausschnitte des Boards); auf der Website bleiben nur Kampagnen-Parameter{" "}
          <code>utm_…</code>. Als Seitentitel senden wir nur allgemeine Bezeichnungen wie „Board“
          oder „Workspace“, nie Namen von Boards oder Workspaces. Von fremden Seiten, über die du
          kommst, erfassen wir nur die Domain.
        </li>
        <li>
          <strong>Einzelne Aktionen ohne personenbezogene Inhalte:</strong> Klick auf „Kostenlos
          starten“ (mit der Stelle auf der Seite), abgeschlossene Registrierung, Anmeldung mit
          Passwort, Board angelegt (leer, mit Startvorlage samt deren Namen oder mit eigener
          Vorlage), Share-Link erstellt, Einladungen verschickt (nur die Anzahl), Teilnahme an einer
          Live-Sitzung (Mitglied oder Gast) und Export (Format). Keine Board-Inhalte, keine Namen,
          keine E-Mail-Adressen und keine Bewegungen auf dem Board.
        </li>
        <li>
          <strong>Technische Angaben:</strong> Browser und Version, Betriebssystem und Gerätetyp
          (aus der Browser-Kennung, die jeder Browser bei jedem Aufruf mitschickt),
          Spracheinstellung, ungefähres Land (aus der gekürzten IP-Adresse) und die Uhrzeit des
          Aufrufs.
        </li>
      </ul>
      <p>
        Rechtsgrundlage ist Art. 6 Abs. 1 lit. f DSGVO, unser berechtigtes Interesse an einer
        datensparsamen Reichweitenmessung, um Website und App zu verbessern. Die Messdaten löschen
        wir nach 12 Monaten. Ohne JavaScript findet keine Messung statt.
      </p>
      <p>
        <strong>Widerspruch:</strong> Du kannst der Messung jederzeit widersprechen (Art. 21 DSGVO),
        auf drei Wegen: mit dem Schalter unten, mit der Einstellung „Do Not Track“ oder mit „Global
        Privacy Control“ (GPC) in deinem Browser. Dann lädt dein Browser den Tracker gar nicht erst
        und sendet keine Messdaten; das prüfen wir auch vor jedem einzelnen Aufruf. Kommt trotzdem
        ein Aufruf mit Widerspruch bei unserem Server an (etwa aus einem noch offenen Tab), verwirft
        er ihn. Der Schalter speichert deinen Widerspruch im Cookie <code>wyt_optout</code> für
        wytboard.com und app.wytboard.com; er gilt für diesen Browser auf diesem Gerät. Löschst du
        deine Cookies, ist er weg – dann schalte ihn hier erneut aus.
      </p>
      <TrackingOptOutToggle
        initialOptedOut={optedOut}
        cookieDomain={cookieDomain}
        secure={secure}
      />

      {/* ENTWURF – anwaltlich prüfen (ADR-006): Tabelle und Begründung „kein Banner“ */}
      <h2>8. Cookies und Speicherung im Browser</h2>
      <p>
        Wir speichern im Browser nur, was für den Dienst, den du nutzt, unbedingt erforderlich ist –
        oder was du selbst ausgelöst hast (Sprachwahl, Widerspruch, Gastname, Ton am Timer-Ende).
        Dafür ist keine Einwilligung nötig (§ 25 Abs. 2 Nr. 2 TDDDG). Die Reichweitenmessung
        (Abschnitt 7) speichert nichts im Browser und liest keine Geräte-Merkmale aus; sie beruht
        auf unserem berechtigten Interesse, und du kannst ihr jederzeit widersprechen. Deshalb
        zeigen wir kein Cookie-Banner. Fremde Dienste binden wir nicht ein: keine Schriften,
        Skripte, Videos oder Karten von Drittanbietern. Erst wenn du „Mit Google anmelden“
        anklickst, verbindet sich dein Browser mit Google.
      </p>
      <div className="mb-3 overflow-x-auto">
        <table className="w-full border-collapse text-left text-sm [&_td]:border-t [&_td]:border-border [&_td]:px-2 [&_td]:py-2 [&_td]:align-top [&_th]:px-2 [&_th]:py-2 [&_th]:font-semibold">
          <caption className="sr-only">Cookies und Einträge im Browser-Speicher</caption>
          <thead>
            <tr>
              <th scope="col">Name</th>
              <th scope="col">Zweck</th>
              <th scope="col">Laufzeit</th>
              <th scope="col">Rechtsgrundlage</th>
            </tr>
          </thead>
          <tbody>
            <tr>
              <td>
                <code>better-auth.session_token</code> (Cookie)
              </td>
              <td>
                Hält dich angemeldet. Nur nach der Anmeldung, für wytboard.com und app.wytboard.com,
                damit Website und App dieselbe Anmeldung sehen.
              </td>
              <td>30 Tage</td>
              <td rowSpan={3}>
                § 25 Abs. 2 Nr. 2 TDDDG; Art. 6 Abs. 1 lit. b DSGVO (Nutzungsverhältnis)
              </td>
            </tr>
            <tr>
              <td>
                <code>better-auth.session_data</code> (Cookie)
              </td>
              <td>Zwischenspeicher der Anmeldung, damit nicht jeder Aufruf die Datenbank fragt.</td>
              <td>5 Minuten</td>
            </tr>
            <tr>
              <td>
                <code>better-auth.state</code> (Cookie)
              </td>
              <td>
                Sichert die Anmeldung über Google ab (nur nach Klick auf „Mit Google anmelden“).
              </td>
              <td>5 Minuten</td>
            </tr>
            <tr>
              <td>
                <code>wyt_share</code> (Cookie)
              </td>
              <td>
                Erlaubt Gästen ohne Konto den Zugriff auf das Board des geöffneten Share-Links
                (app.wytboard.com).
              </td>
              <td>12 Stunden</td>
              <td rowSpan={2}>
                § 25 Abs. 2 Nr. 2 TDDDG; Art. 6 Abs. 1 lit. b DSGVO sowie lit. f DSGVO (Limits und
                Abstimmungen fair halten)
              </td>
            </tr>
            <tr>
              <td>
                <code>wyt_guest</code> (Cookie)
              </td>
              <td>
                Zufällige, von uns signierte Gast-Kennung, damit Kommentare und Stimmen eines Gastes
                ihm zugeordnet bleiben und sich Limits nicht umgehen lassen (app.wytboard.com).
              </td>
              <td>30 Tage</td>
            </tr>
            <tr>
              <td>
                <code>wytboard_lang</code> (Cookie)
              </td>
              <td>
                Die Sprache, die du über „DE | EN“ gewählt hast – nur „de“ oder „en“, keine Kennung.
                Nur nach dieser Wahl, für wytboard.com und app.wytboard.com.
              </td>
              <td>1 Jahr</td>
              <td>§ 25 Abs. 2 Nr. 2 TDDDG; Art. 6 Abs. 1 lit. f DSGVO</td>
            </tr>
            <tr>
              <td>
                <code>wyt_optout</code> (Cookie)
              </td>
              <td>
                Dein Widerspruch gegen die Reichweitenmessung (Wert „1“, Abschnitt 7). Nur nach
                Klick auf den Schalter, für wytboard.com und app.wytboard.com; für Skripte lesbar,
                damit der Tracker ihn vor jedem Aufruf prüfen kann.
              </td>
              <td>400 Tage</td>
              <td>§ 25 Abs. 2 Nr. 2 TDDDG; Art. 6 Abs. 1 lit. c DSGVO i. V. m. Art. 21 DSGVO</td>
            </tr>
            <tr>
              <td>
                <code>wytboard.guestName</code> (lokaler Speicher)
              </td>
              <td>
                Dein Anzeigename als Gast, damit du ihn beim nächsten Share-Link nicht neu eingeben
                musst. Nur nach deiner Eingabe, nur in deinem Browser (app.wytboard.com).
              </td>
              <td>bis du ihn im Browser löschst</td>
              <td rowSpan={2}>§ 25 Abs. 2 Nr. 2 TDDDG; Art. 6 Abs. 1 lit. b DSGVO</td>
            </tr>
            <tr>
              <td>
                <code>wytboard.timerSound</code> (lokaler Speicher)
              </td>
              <td>
                Ob am Ende des Timers ein Ton kommt („on“/„off“). Nur nach Klick auf den
                Ton-Schalter im Board.
              </td>
              <td>bis du ihn im Browser löschst</td>
            </tr>
          </tbody>
        </table>
      </div>
      <p>
        Alle Cookies außer <code>wyt_optout</code> sind für Skripte nicht lesbar (HttpOnly). Alle
        werden nur verschlüsselt übertragen (Secure; die Namen der Anmelde-Cookies beginnen dann mit{" "}
        <code>__Secure-</code>) und nicht an fremde Seiten mitgeschickt (SameSite=Lax).
      </p>

      <h2>9. Hosting und E-Mail-Versand</h2>
      <p>
        wytboard läuft in einem Rechenzentrum in Deutschland bei der Mittwald CM Service GmbH &amp;
        Co. KG, Königsberger Straße 4–6, 32339 Espelkamp, mit der ein Auftragsverarbeitungsvertrag
        besteht. Datenbank, hochgeladene Bilder und E-Mail-Versand (Absender no-reply@wytboard.com)
        laufen ebenfalls dort. Beim Aufruf der Website verarbeitet der Hoster technisch notwendige
        Verbindungsdaten (z. B. IP-Adresse) zur Auslieferung. Schriftarten werden von unserem
        eigenen Server geladen, nicht von Drittanbietern.
      </p>

      <h2>10. Speicherdauer</h2>
      <p>
        Kontodaten und Workspace-Inhalte speichern wir, solange das Konto bzw. der Workspace
        besteht. Gelöschte Boards kommen zunächst in den Papierkorb, aus dem sie wiederhergestellt
        oder endgültig gelöscht werden können. Messdaten der Reichweitenmessung löschen wir nach 12
        Monaten. Board-Versionen werden je nach Tarif bis zu 365 Tage aufbewahrt. Sitzungen,
        Anmeldecodes, Links zum Zurücksetzen des Passworts und Einladungen laufen automatisch ab.
        Offene Registrierungen löschen wir mit der Bestätigung; nicht bestätigte verfallen nach 24
        Stunden und werden bei der nächsten Registrierung oder Bestätigung gelöscht. In
        Sicherungskopien unseres Hosters können Daten nach dem Löschen noch für begrenzte Zeit
        enthalten sein.
      </p>

      <h2>11. Deine Rechte</h2>
      <p>
        Du hast das Recht auf Auskunft (Art. 15), Berichtigung (Art. 16), Löschung (Art. 17),
        Einschränkung (Art. 18), Datenübertragbarkeit (Art. 20) und Widerspruch gegen Verarbeitungen
        auf Grundlage berechtigter Interessen (Art. 21 DSGVO). Schreib uns dazu an {mail}. Außerdem
        kannst du dich bei einer Datenschutz-Aufsichtsbehörde beschweren, zum Beispiel beim
        Hamburgischen Beauftragten für Datenschutz und Informationsfreiheit.
      </p>
    </LegalPage>
  );
}
