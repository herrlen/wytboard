import type { Metadata } from "next";
import { LegalPage } from "@/components/marketing/legal-page";
import { OPERATOR } from "@/lib/operator";

export const metadata: Metadata = {
  title: "Datenschutz",
  alternates: { canonical: "/datenschutz" },
};

// Beschreibt, was die Anwendung tatsächlich tut (Stand 2026-10-18: Registrierung mit
// Bestätigungslink (ADR-005), Passwort, Zurücksetzen,
// Anmeldelink für Konten ohne Passwort, Zähler je Adresse, Google, Sprach-Cookie, Gast-Cookie,
// Domain-Beitritt (ADR-002), Betreiber-Übersicht (ADR-003), Härtung (ADR-004), Matomo ohne
// Cookies (ADR-006)). Aufbau nach inhouseticket, für wytboard neu geschrieben – noch NICHT
// anwaltlich geprüft. Bei neuen Funktionen mitziehen.
// ENTWURF – anwaltlich prüfen: Abschnitt 2 (Satz zu Analyse-Cookies) und Abschnitt 7 (Matomo).
// Offene Frage für die Prüfung: Reicht Art. 6 Abs. 1 lit. f DSGVO, und greift § 25 TDDDG, weil der
// Tracker Browser-Merkmale (z. B. Bildschirmauflösung) ausliest?
export default function DatenschutzPage() {
  const mail = <a href={`mailto:${OPERATOR.email}`}>{OPERATOR.email}</a>;
  return (
    <LegalPage>
      <h1>Datenschutzerklärung</h1>
      <p className="text-sm text-text-muted">Stand: 18. Oktober 2026</p>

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
        Reichweitenmessung (Abschnitt 7) setzen wir keine Cookies und speichern nichts im Browser.
      </p>

      <h2>3. Welche Daten wir verarbeiten</h2>
      <ul>
        <li>
          <strong>Konto:</strong> E-Mail-Adresse, Name (bei der Registrierung angegeben, sonst aus
          der E-Mail-Adresse vorgeschlagen, änderbar), Mitgliedschaften und Rollen in Workspaces.
        </li>
        <li>
          <strong>Registrierung:</strong> Registrierst du dich mit Name, E-Mail-Adresse und
          Passwort, legen wir noch kein Konto an. Wir speichern diese Angaben zunächst als offene
          Registrierung – das Passwort nur als Hash (scrypt mit zufälligem Salt) – zusammen mit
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
          nur einen Hash (Verfahren scrypt mit zufälligem Salt), nie das Passwort selbst. Alternativ
          ist die Anmeldung per Link an deine E-Mail-Adresse möglich; dafür speichern wir einen
          einmal nutzbaren Code nur als Hash, der nach 15 Minuten abläuft. Wer sich ohne Passwort
          anmeldet, legt danach eines fest.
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
          speichern wir die Kennung deines Google-Kontos und die Token, die Google bei der Anmeldung
          ausstellt; sie dienen nur der Anmeldung. Auf weitere Daten deines Google-Kontos greifen
          wir auf diesem Weg nicht zu. Anbieter ist die Google Ireland Limited; sie kann Daten an
          ihre Muttergesellschaft Google LLC in den USA übermitteln, gestützt auf den EU-US Data
          Privacy Framework und die Standardvertragsklauseln. Ob du diesen Weg nutzt, entscheidest
          du – Passwort und Anmeldelink funktionieren ohne ihn. Auch nach einer Anmeldung über
          Google legst du ein Passwort fest.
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
          Der Hinweis an eine Adresse, die schon ein Konto hat: Art. 6 Abs. 1 lit. f DSGVO, das
          berechtigte Interesse, Kontoinhaber über Registrierungsversuche mit ihrer Adresse zu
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
        Workspace-Inhaber verantwortlich; wir verarbeiten sie in dessen Auftrag (Art. 28 DSGVO).
        Einen Auftragsverarbeitungsvertrag stellen wir auf Anfrage bereit.
      </p>

      <h2>5. KI-Funktionen (wytAI)</h2>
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
          <strong>Ohne Cookies:</strong> Matomo setzt keine Cookies und legt nichts im Browser ab.
          Aufrufe desselben Besuchs fasst Matomo über einen Hash aus gekürzter IP-Adresse und
          Browser-Merkmalen zusammen, der täglich wechselt – über mehrere Tage erkennt Matomo dich
          nicht wieder.
        </li>
        <li>
          <strong>Gekürzte IP-Adresse:</strong> Dein Browser schickt die Messdaten nur an unseren
          eigenen Server (Adresse <code>/stat</code>), der sie an Matomo weiterreicht. Vorher kürzen
          wir die IP-Adresse (IPv4 auf die ersten zwei, IPv6 auf die ersten sechs Bytes); die
          vollständige Adresse erreicht Matomo nie.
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
          <strong>Technische Angaben:</strong> Browser und Version, Betriebssystem, Gerätetyp,
          Bildschirmauflösung, Spracheinstellung, ungefähres Land (aus der gekürzten IP-Adresse) und
          Ladezeiten der Seite.
        </li>
      </ul>
      <p>
        Rechtsgrundlage ist Art. 6 Abs. 1 lit. f DSGVO, unser berechtigtes Interesse an einer
        datensparsamen Reichweitenmessung, um Website und App zu verbessern. Die Messdaten löschen
        wir nach 12 Monaten. Du kannst der Messung jederzeit widersprechen: Schalte in deinem
        Browser „Do Not Track“ ein – dann sendet dein Browser keine Messdaten an uns. Ohne
        JavaScript findet keine Messung statt.
      </p>

      <h2>8. Cookies und Speicherung im Browser</h2>
      <p>
        Wir setzen ausschließlich technisch notwendige Cookies: Cookies für die Anmeldung (Sitzung;
        bei der Anmeldung über Google zusätzlich eines, das den Ablauf höchstens 5 Minuten lang
        absichert), – wenn ihr ein Board als Gast über einen Link öffnet – eines, das den Zugriff
        auf dieses Board erlaubt (12 Stunden), und eines mit einer zufälligen, von uns signierten
        Gast-Kennung (<code>wyt_guest</code>, 30 Tage), damit eure Kommentare und Stimmen euch
        zugeordnet bleiben und sich Limits nicht umgehen lassen, und – nur wenn ihr über den
        Umschalter „DE | EN“ eine Sprache wählt – das Cookie <code>wytboard_lang</code>. Es enthält
        nur „de“ oder „en“, keine Kennung, gilt ein Jahr, ist für Skripte nicht lesbar (HttpOnly),
        wird nur verschlüsselt übertragen (Secure) und nicht an fremde Seiten mitgeschickt
        (SameSite=Lax). Damit die Wahl auf der Website und in der App gleich ist, gilt es für
        wytboard.com und dessen Subdomains. Den Gäste-Namen legen wir im Speicher des Browsers ab.
        Dafür ist keine Einwilligung erforderlich (§ 25 Abs. 2 TDDDG).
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
