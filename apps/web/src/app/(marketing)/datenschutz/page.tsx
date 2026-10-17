import type { Metadata } from "next";
import { LegalPage } from "@/components/marketing/legal-page";
import { OPERATOR } from "@/lib/operator";

export const metadata: Metadata = {
  title: "Datenschutz",
  alternates: { canonical: "/datenschutz" },
};

// Beschreibt, was die Anwendung tatsächlich tut (Stand 2026-10-17: Passwort, Zurücksetzen,
// Anmeldelink für Konten ohne Passwort, Zähler je Adresse, Google, Sprach-Cookie). Aufbau nach
// inhouseticket, für wytboard neu geschrieben – noch NICHT anwaltlich geprüft. Bei neuen
// Funktionen mitziehen.
export default function DatenschutzPage() {
  const mail = <a href={`mailto:${OPERATOR.email}`}>{OPERATOR.email}</a>;
  return (
    <LegalPage>
      <h1>Datenschutzerklärung</h1>
      <p className="text-sm text-text-muted">Stand: 17. Oktober 2026</p>

      <h2>1. Verantwortlicher</h2>
      <p>
        {OPERATOR.name}, {OPERATOR.street}, {OPERATOR.city}, {OPERATOR.country}. Inhaber:{" "}
        {OPERATOR.owner}. E-Mail: {mail}
      </p>

      <h2>2. Worum es geht</h2>
      <p>
        wytboard ist ein Online-Whiteboard, auf dem Teams gemeinsam und live an Boards arbeiten. Wir
        verarbeiten nur die Daten, die für Anmeldung, Zusammenarbeit und einen sicheren Betrieb
        nötig sind. Es gibt keine Werbung, kein Tracking über Websites hinweg und keine Cookies zu
        Analysezwecken.
      </p>

      <h2>3. Welche Daten wir verarbeiten</h2>
      <ul>
        <li>
          <strong>Konto:</strong> E-Mail-Adresse, Name (aus der E-Mail-Adresse vorgeschlagen,
          änderbar), Mitgliedschaften und Rollen in Workspaces.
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
          Sicherheit (Sitzungsdaten, Begrenzung von Anfragen je IP-Adresse sowie von
          Anmeldeversuchen und Mails je E-Mail-Adresse, diese nur pseudonymisiert (Hash der
          Adresse); die Zähler liegen nur im Arbeitsspeicher und verfallen spätestens nach 15
          Minuten): Art. 6 Abs. 1 lit. f DSGVO, unser berechtigtes Interesse an einem sicheren
          Betrieb.
        </li>
        <li>
          Anmeldung mit Passwort oder über Google sowie Versand von Anmeldelinks, Links zum
          Zurücksetzen des Passworts, Einladungen und Erwähnungen per E-Mail: Art. 6 Abs. 1 lit. b
          DSGVO.
        </li>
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

      <h2>6. Cookies und Speicherung im Browser</h2>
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

      <h2>7. Hosting und E-Mail-Versand</h2>
      <p>
        wytboard läuft in einem Rechenzentrum in Deutschland bei der Mittwald CM Service GmbH &amp;
        Co. KG, Königsberger Straße 4–6, 32339 Espelkamp, mit der ein Auftragsverarbeitungsvertrag
        besteht. Datenbank, hochgeladene Bilder und E-Mail-Versand (Absender no-reply@wytboard.com)
        laufen ebenfalls dort. Beim Aufruf der Website verarbeitet der Hoster technisch notwendige
        Verbindungsdaten (z. B. IP-Adresse) zur Auslieferung. Schriftarten werden von unserem
        eigenen Server geladen, nicht von Drittanbietern.
      </p>

      <h2>8. Speicherdauer</h2>
      <p>
        Kontodaten und Workspace-Inhalte speichern wir, solange das Konto bzw. der Workspace
        besteht. Gelöschte Boards kommen zunächst in den Papierkorb, aus dem sie wiederhergestellt
        oder endgültig gelöscht werden können. Board-Versionen werden je nach Tarif bis zu 365 Tage
        aufbewahrt. Sitzungen, Anmeldecodes, Links zum Zurücksetzen des Passworts und Einladungen
        laufen automatisch ab. In Sicherungskopien unseres Hosters können Daten nach dem Löschen
        noch für begrenzte Zeit enthalten sein.
      </p>

      <h2>9. Deine Rechte</h2>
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
