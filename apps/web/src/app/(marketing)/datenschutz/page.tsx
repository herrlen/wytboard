import type { Metadata } from "next";
import { LegalPage } from "@/components/marketing/legal-page";
import { StatOptOut } from "@/components/marketing/stat-opt-out";
import { t } from "@/i18n";
import { OPERATOR } from "@/lib/operator";

export const metadata: Metadata = {
  title: "Datenschutz",
  alternates: { canonical: "/datenschutz" },
};

// Beschreibt, was die Anwendung tatsächlich tut (Stand Sprint 7b). Aufbau nach inhouseticket,
// für wytboard neu geschrieben – noch NICHT anwaltlich geprüft. Bei neuen Funktionen mitziehen.
export default function DatenschutzPage() {
  const mail = <a href={`mailto:${OPERATOR.email}`}>{OPERATOR.email}</a>;
  return (
    <LegalPage>
      <h1>Datenschutzerklärung</h1>
      <p className="text-sm text-text-muted">Stand: 14. Oktober 2026</p>

      <h2>1. Verantwortlicher</h2>
      <p>
        {OPERATOR.name}, {OPERATOR.street}, {OPERATOR.city}, {OPERATOR.country}. Vertreten durch die
        Geschäftsführerin {OPERATOR.managingDirector}. E-Mail: {mail}
      </p>

      <h2>2. Worum es geht</h2>
      <p>
        wytboard ist ein Online-Whiteboard, auf dem Teams gemeinsam und live an Boards arbeiten. Wir
        verarbeiten nur die Daten, die für Anmeldung, Zusammenarbeit und einen sicheren Betrieb
        nötig sind. Es gibt keine Werbung, kein Tracking über Websites hinweg und keine Cookies zu
        Analysezwecken. Auf wytboard.com zählen wir Seitenaufrufe mit einer selbst betriebenen,
        cookielosen Statistik (Abschnitt 7) – in der Anwendung selbst nicht.
      </p>

      <h2>3. Welche Daten wir verarbeiten</h2>
      <ul>
        <li>
          <strong>Konto:</strong> E-Mail-Adresse, Name (aus der E-Mail-Adresse vorgeschlagen,
          änderbar), Mitgliedschaften und Rollen in Workspaces.
        </li>
        <li>
          <strong>Anmeldung:</strong> Für den Anmeldelink per E-Mail speichern wir einen einmal
          nutzbaren Code, der nach 15 Minuten abläuft.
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
          Sicherheit (Sitzungsdaten, Begrenzung von Anfragen): Art. 6 Abs. 1 lit. f DSGVO, unser
          berechtigtes Interesse an einem sicheren Betrieb.
        </li>
        <li>
          Versand von Anmeldelinks, Einladungen und Erwähnungen per E-Mail: Art. 6 Abs. 1 lit. b
          DSGVO.
        </li>
      </ul>
      <p>
        Für die Inhalte, die ein Unternehmen oder Team in seinem Workspace anlegt, ist der jeweilige
        Workspace-Inhaber verantwortlich; wir verarbeiten sie in dessen Auftrag (Art. 28 DSGVO). Den
        Auftragsverarbeitungsvertrag findest du unter <a href="/avv">wytboard.com/avv</a>.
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
        Wir setzen ausschließlich technisch notwendige Cookies: eines für die Anmeldung (Sitzung)
        und – wenn ihr ein Board als Gast über einen Link öffnet – eines, das den Zugriff auf dieses
        Board erlaubt. Gäste-Name und eine zufällige Gast-Kennung legen wir im Speicher des Browsers
        ab, ebenso deinen Widerspruch gegen die Statistik (Abschnitt 7), falls du ihn erklärst.
        Dafür ist keine Einwilligung erforderlich (§ 25 Abs. 2 TDDDG).
      </p>

      {/* Offene Frage an den Anwalt (docs/RECHT-OFFENE-FRAGEN.md): Reicht cookielose Messung
          ohne Einwilligung, oder greift § 25 Abs. 1 TDDDG wegen des Skripts im Browser? */}
      <h2>7. Reichweitenmessung (Statistik)</h2>
      <p>
        Auf unserer Website wytboard.com – nicht in der Anwendung unter app.wytboard.com – messen
        wir mit der Open-Source-Software Matomo, welche Seiten wie oft aufgerufen werden, um die
        Website zu verbessern. Matomo betreiben wir selbst auf Servern unseres Hosters in
        Deutschland; Daten gehen an keinen Dritten. Wir setzen dafür <strong>keine Cookies</strong>{" "}
        und erstellen keine Profile über mehrere Besuche hinweg. Alle Aufrufe laufen über unseren
        eigenen Server, der die IP-Adresse kürzt, bevor sie an Matomo geht (IPv4 um zwei Bytes, z.
        B. 192.168.0.0); Matomo sieht die vollständige IP-Adresse nie. Verarbeitet werden die
        aufgerufene Seite, Uhrzeit, Herkunftsseite, Browser, Betriebssystem, Bildschirmgröße und
        Spracheinstellung. Rechtsgrundlage ist unser berechtigtes Interesse an einer
        bedarfsgerechten Website (Art. 6 Abs. 1 lit. f DSGVO). Die Rohdaten löschen wir nach sechs
        Monaten, danach bleiben nur zusammengefasste Zahlen ohne Personenbezug.
      </p>
      <p>
        Hat dein Browser „Do Not Track“ oder „Global Privacy Control“ eingeschaltet, messen wir
        nichts. Du kannst der Messung außerdem hier widersprechen; dein Widerspruch wird im Speicher
        deines Browsers vermerkt (kein Cookie) und gilt für diesen Browser:
      </p>
      <StatOptOut
        texts={{
          label: t("legal.stat.label"),
          on: t("legal.stat.on"),
          off: t("legal.stat.off"),
        }}
      />

      <h2>8. Hosting und E-Mail-Versand</h2>
      <p>
        wytboard läuft in einem Rechenzentrum in Deutschland bei der Mittwald CM Service GmbH &amp;
        Co. KG, Königsberger Straße 4–6, 32339 Espelkamp, mit der ein Auftragsverarbeitungsvertrag
        besteht. Datenbank, hochgeladene Bilder und E-Mail-Versand (Absender no-reply@wytboard.com)
        laufen ebenfalls dort. Beim Aufruf der Website verarbeitet der Hoster technisch notwendige
        Verbindungsdaten (z. B. IP-Adresse) zur Auslieferung. Schriftarten werden von unserem
        eigenen Server geladen, nicht von Drittanbietern.
      </p>

      <h2>9. Speicherdauer</h2>
      <p>
        Kontodaten und Workspace-Inhalte speichern wir, solange das Konto bzw. der Workspace
        besteht. Gelöschte Boards kommen zunächst in den Papierkorb, aus dem sie wiederhergestellt
        oder endgültig gelöscht werden können. Board-Versionen werden je nach Tarif bis zu 365 Tage
        aufbewahrt. Sitzungen, Anmeldecodes und Einladungen laufen automatisch ab. In
        Sicherungskopien unseres Hosters können Daten nach dem Löschen noch für begrenzte Zeit
        enthalten sein.
      </p>

      <h2>10. Deine Rechte</h2>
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
