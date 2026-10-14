import type { Metadata } from "next";
import { TECH_LIMITS } from "@wytboard/shared";
import { DraftNotice } from "@/components/marketing/draft-notice";
import { LegalPage } from "@/components/marketing/legal-page";
import { OPERATOR } from "@/lib/operator";

export const metadata: Metadata = {
  title: "Vertrag zur Auftragsverarbeitung",
  alternates: { canonical: "/avv" },
};

// ENTWURF (Sprint 7b) – noch NICHT anwaltlich geprüft. Offene Punkte: docs/RECHT-OFFENE-FRAGEN.md.
// Die technischen Maßnahmen (Anlage 1) beschreiben den echten Stand – bei Änderungen mitziehen.
export default function AvvPage() {
  const mail = <a href={`mailto:${OPERATOR.email}`}>{OPERATOR.email}</a>;
  return (
    <LegalPage>
      <h1>Vertrag zur Auftragsverarbeitung (Art. 28 DSGVO)</h1>
      <DraftNotice />
      <p className="text-sm text-text-muted">Stand: 14. Oktober 2026</p>
      <p>
        zwischen dem Kunden, der wytboard als Unternehmer nutzt („Verantwortlicher“), und der{" "}
        {OPERATOR.name}, {OPERATOR.street}, {OPERATOR.city} („Auftragsverarbeiter“). Dieser Vertrag
        ergänzt die <a href="/agb">Allgemeinen Geschäftsbedingungen</a> und gilt, sobald der Kunde
        einen Workspace anlegt oder nutzt.
      </p>

      <h2>1. Gegenstand und Dauer</h2>
      <p>
        Der Auftragsverarbeiter stellt das Online-Whiteboard wytboard bereit und verarbeitet dabei
        personenbezogene Daten im Auftrag des Verantwortlichen. Der Vertrag läuft so lange wie der
        Hauptvertrag über die Nutzung von wytboard.
      </p>

      <h2>2. Art, Zweck und Umfang der Verarbeitung</h2>
      <ul>
        <li>
          <strong>Zweck:</strong> Speichern, Darstellen und Synchronisieren von Boards in Echtzeit,
          Verwalten von Mitgliedern und Gästen, Kommentare und Benachrichtigungen, Export,
          Versionen, auf Wunsch KI-Funktionen.
        </li>
        <li>
          <strong>Datenarten:</strong> Namen und E-Mail-Adressen von Mitgliedern, Rollen,
          Gast-Namen, Inhalte von Boards (Texte, Bilder, Formen), Kommentare und Erwähnungen,
          Zeitstempel von Änderungen, technische Verbindungsdaten.
        </li>
        <li>
          <strong>Betroffene:</strong> Beschäftigte und Beauftragte des Verantwortlichen, von ihm
          eingeladene Gäste sowie Personen, die in Board-Inhalten genannt werden.
        </li>
      </ul>

      <h2>3. Weisungen</h2>
      <p>
        Der Auftragsverarbeiter verarbeitet die Daten nur auf dokumentierte Weisung des
        Verantwortlichen. Diese Weisungen sind abschließend in diesem Vertrag und in den
        Einstellungen festgelegt, die der Verantwortliche in wytboard vornimmt (z. B. Freigaben,
        Löschungen, Einschalten der KI). Weitere Weisungen erteilt er in Textform an {mail}. Hält
        der Auftragsverarbeiter eine Weisung für rechtswidrig, weist er unverzüglich darauf hin.
        Eine Verarbeitung aufgrund gesetzlicher Pflichten teilt er vorher mit, sofern das Gesetz
        dies nicht verbietet.
      </p>

      <h2>4. Vertraulichkeit</h2>
      <p>
        Alle Personen, die beim Auftragsverarbeiter Zugang zu den Daten haben, sind zur
        Vertraulichkeit verpflichtet. Zugriff auf Inhalte von Boards nehmen sie nur, soweit es für
        Betrieb, Fehlerbehebung oder Support auf Anfrage des Verantwortlichen nötig ist.
      </p>

      <h2>5. Technische und organisatorische Maßnahmen</h2>
      <p>
        Der Auftragsverarbeiter trifft die Maßnahmen nach Art. 32 DSGVO, die in Anlage 1 beschrieben
        sind. Er darf sie weiterentwickeln, solange das Schutzniveau nicht sinkt.
      </p>

      <h2>6. Unterauftragsverarbeiter</h2>
      <p>
        Der Verantwortliche stimmt dem Einsatz der in Anlage 2 genannten Unterauftragsverarbeiter
        zu. Neue oder geänderte Unterauftragsverarbeiter kündigt der Auftragsverarbeiter mindestens
        vier Wochen vorher per E-Mail an; der Verantwortliche kann aus wichtigem
        datenschutzrechtlichem Grund widersprechen und, wenn keine Lösung gefunden wird, den Vertrag
        zum Wechsel kündigen. Der Auftragsverarbeiter verpflichtet Unterauftragsverarbeiter
        vertraglich auf dieselben Datenschutzpflichten.
      </p>

      <h2>7. Unterstützung des Verantwortlichen</h2>
      <p>
        Der Auftragsverarbeiter unterstützt den Verantwortlichen bei Anfragen Betroffener (Auskunft,
        Berichtigung, Löschung, Einschränkung, Datenübertragbarkeit), bei der Sicherheit der
        Verarbeitung, bei Datenschutz-Folgenabschätzungen und bei Meldungen an Behörden. Wendet sich
        eine betroffene Person direkt an ihn, leitet er die Anfrage an den Verantwortlichen weiter.
      </p>

      <h2>8. Meldung von Datenschutzverletzungen</h2>
      <p>
        Wird dem Auftragsverarbeiter eine Verletzung des Schutzes personenbezogener Daten bekannt,
        informiert er den Verantwortlichen unverzüglich, spätestens innerhalb von 48 Stunden, mit
        den Angaben nach Art. 33 Abs. 3 DSGVO, soweit sie vorliegen.
      </p>

      <h2>9. Löschung und Rückgabe</h2>
      <p>
        Boards kann der Verantwortliche jederzeit exportieren und löschen; gelöschte Boards bleiben
        bis zu {TECH_LIMITS.trashRetentionDays} Tage im Papierkorb. Nach Ende des Vertrags löscht
        der Auftragsverarbeiter alle Daten des Verantwortlichen, sofern keine gesetzliche
        Aufbewahrungspflicht besteht. Sicherungskopien werden im regulären Rhythmus überschrieben.
      </p>

      <h2>10. Nachweise und Kontrollen</h2>
      <p>
        Der Auftragsverarbeiter stellt dem Verantwortlichen auf Anfrage die Informationen zur
        Verfügung, die zum Nachweis der Pflichten aus diesem Vertrag nötig sind. Kontrollen vor Ort
        sind nach rechtzeitiger Ankündigung während der Geschäftszeiten möglich, ohne den Betrieb zu
        stören; vorrangig genügen schriftliche Auskünfte und Nachweise des Hosters.
      </p>

      <h2>11. Haftung und Schlussbestimmungen</h2>
      <p>
        Für die Haftung gilt Art. 82 DSGVO; im Übrigen gelten die Regeln der AGB. Bei Widersprüchen
        geht dieser Vertrag den AGB in Fragen des Datenschutzes vor. Änderungen bedürfen der
        Textform.
      </p>

      <h2>Anlage 1: Technische und organisatorische Maßnahmen</h2>
      <ul>
        <li>
          <strong>Ort der Verarbeitung:</strong> ausschließlich Rechenzentren der Mittwald CM
          Service GmbH &amp; Co. KG in Deutschland (ISO-27001-zertifiziert); Zutritts- und
          Zugangskontrolle durch den Hoster.
        </li>
        <li>
          <strong>Verschlüsselung:</strong> Übertragung nur per TLS (HTTPS, WSS). API-Schlüssel für
          die KI werden mit AES-256-GCM verschlüsselt gespeichert und nie wieder angezeigt. Token
          von Einladungen und Share-Links werden nur als Hash gespeichert.
        </li>
        <li>
          <strong>Zugriffskontrolle:</strong> Anmeldung per Einmal-Link oder Google-Konto, keine
          Passwörter. Rollen je Workspace (Inhaber, Admin, Mitglied, Gast); jede Anfrage und jede
          Echtzeit-Verbindung wird serverseitig geprüft. Share-Links lassen sich widerrufen.
        </li>
        <li>
          <strong>Trennung:</strong> Jede Datenbankabfrage ist auf den jeweiligen Workspace
          beschränkt (Mandantentrennung).
        </li>
        <li>
          <strong>Verfügbarkeit:</strong> Projekt-Sicherung beim Hoster; zusätzliche
          Datenbanksicherungen mit Wiederherstellungstest sind vorbereitet. Board-Versionen je nach
          Tarif.
        </li>
        <li>
          <strong>Missbrauchsschutz:</strong> Begrenzung der Anfragen je Person und Workspace
          (Rate-Limits), insbesondere für Anmeldung und KI.
        </li>
        <li>
          <strong>Protokolle:</strong> Betriebsprotokolle enthalten keine personenbezogenen Daten
          wie Namen, E-Mail-Adressen oder Board-Inhalte.
        </li>
        <li>
          <strong>Organisation:</strong> Zugang zu den Servern nur für namentlich bestimmte Personen
          mit Schlüssel-Anmeldung; Änderungen am System nur über geprüfte Versionen.
        </li>
      </ul>

      <h2>Anlage 2: Unterauftragsverarbeiter</h2>
      <ul>
        <li>
          Mittwald CM Service GmbH &amp; Co. KG, Königsberger Straße 4–6, 32339 Espelkamp,
          Deutschland – Hosting der Anwendung, Datenbank, Dateiablage und E-Mail-Versand.
        </li>
      </ul>
      <p>
        <strong>Hinweis zur KI:</strong> Schaltet der Verantwortliche die KI ein, sendet wytboard
        die jeweilige Anfrage mit dem eigenen API-Schlüssel des Verantwortlichen an Anthropic PBC
        (USA). Anthropic wird dabei auf Grundlage des Vertrags zwischen dem Verantwortlichen und
        Anthropic tätig, nicht als Unterauftragsverarbeiter von wytboard.
      </p>
    </LegalPage>
  );
}
