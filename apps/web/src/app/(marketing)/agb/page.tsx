import type { Metadata } from "next";
import Link from "next/link";
import { TECH_LIMITS } from "@wytboard/shared";
import { LegalPage } from "@/components/marketing/legal-page";
import { OPERATOR } from "@/lib/operator";

export const metadata: Metadata = {
  title: "AGB",
  alternates: { canonical: "/agb" },
};

const STORAGE_GB = TECH_LIMITS.workspaceStorageMaxBytes / 1024 ** 3;

// ENTWURF – anwaltlich prüfen. Aufbau nach den geprüften AGB von inhouseticket (10.10.2026), für
// wytboard neu geschrieben: Boards, Workspaces, Gäste über Share-Links, Live-Zusammenarbeit,
// Bilder auf dem Server (Kontingent je Workspace), KI mit eigenem Anthropic-Schlüssel, kostenloser
// Tarif, spätere kostenpflichtige Tarife ohne Preise (Sprint 8 offen).
// Seit 19.10. gibt es neue Konten nur mit Firmen-Adresse (ADR-007) – „nur Unternehmer“ in Ziffer 1
// passt damit zur Anwendung, die frühere offene Frage dazu entfällt.
// Offene Fragen für die Prüfung: (1) Löschen eines Workspaces gibt es in der App noch nicht –
// Ziffer 8 sagt „auf Anforderung per E-Mail“. (2) Aufbewahrung in Sicherungen: konkrete Frist
// fehlt, bis die eigene Sicherung (Sprint 9) steht. (3) KI: Verantwortung und Haftung für Eingaben
// an Anthropic und für Ergebnisse (Ziffer 5), auch beim Zugriff über den MCP-Server mit dem
// eigenen Claude des Kunden. (4) Änderungsklausel per Schweigen (Ziffer 10) für den kostenlosen
// Tarif.
export default function AgbPage() {
  const mail = <a href={`mailto:${OPERATOR.email}`}>{OPERATOR.email}</a>;
  return (
    <LegalPage>
      <h1>Allgemeine Geschäftsbedingungen</h1>
      <p className="text-sm text-text-muted">Stand: 19. Oktober 2026</p>

      <h2>1. Anbieter und Geltungsbereich</h2>
      <p>
        Anbieter von wytboard ist {OPERATOR.name}, Inhaber {OPERATOR.owner}, {OPERATOR.street},{" "}
        {OPERATOR.city}, {OPERATOR.country} („wir“). Diese Bedingungen gelten für die Nutzung von
        wytboard.com und app.wytboard.com durch Unternehmen, Selbstständige, Vereine und öffentliche
        Stellen („Kunde“). wytboard richtet sich nicht an Verbraucher im Sinne von § 13 BGB; mit der
        Registrierung bestätigt die Person, dass sie wytboard für berufliche oder gewerbliche Zwecke
        nutzt. Ein Konto lässt sich nur mit einer geschäftlichen E-Mail-Adresse anlegen, also einer
        Adresse unter der Domain des Unternehmens oder der Organisation; Adressen von
        Freemail-Anbietern sind ausgeschlossen, ebenso Einladungen an solche Adressen. Abweichende
        Bedingungen des Kunden gelten nur, wenn wir ihnen ausdrücklich zustimmen.
      </p>

      <h2>2. Leistung</h2>
      <ul>
        <li>
          wytboard ist ein Online-Whiteboard: Teams legen in einem Workspace Boards an und arbeiten
          darauf gemeinsam und live – mit Stickies, Texten, Formen, Pfeilen, Zeichnungen, Frames,
          Bildern, Vorlagen und Kommentaren. Änderungen erscheinen bei allen, die das Board gerade
          geöffnet haben, in Echtzeit.
        </li>
        <li>
          Die Nutzung im kostenlosen Tarif ist unentgeltlich. Es gelten die in der Anwendung
          angegebenen Grenzen, etwa die Zahl bearbeitbarer Boards, der Umfang der KI-Nutzung und
          verfügbare Exportformate. Für Bilder und gespeicherte Versionen steht je Workspace ein
          Speicher von {STORAGE_GB} GB zur Verfügung; weitere technische Grenzen (z. B. Größe von
          Bildern und Boards) nennt die Anwendung.
        </li>
        <li>
          Wir können später kostenpflichtige Tarife mit zusätzlichen Funktionen oder höheren Grenzen
          anbieten. Sie gelten nur, wenn der Kunde sie gesondert bucht, zu den dann angegebenen
          Preisen und Bedingungen. Ohne Buchung bleibt der Workspace im kostenlosen Tarif.
        </li>
        <li>
          Wir entwickeln den Dienst laufend weiter und dürfen Funktionen ändern, wenn der Kern –
          Boards anlegen, gemeinsam bearbeiten, teilen und exportieren – erhalten bleibt.
        </li>
        <li>
          Wir bemühen uns um eine hohe Verfügbarkeit, schulden aber keine bestimmte Verfügbarkeit.
          Die Live-Verbindung kann kurz unterbrochen sein; die Anwendung verbindet sich dann selbst
          neu. Wartungen kündigen wir nach Möglichkeit vorher an.
        </li>
      </ul>

      <h2>3. Registrierung, Konto und Workspace</h2>
      <ul>
        <li>
          Die Registrierung erfolgt mit Name, E-Mail-Adresse und Passwort; das Konto entsteht erst,
          wenn die Adresse über den zugeschickten Link bestätigt ist. Alternativ ist die
          Registrierung über ein Google-Konto möglich. Die Anmeldung erfolgt mit E-Mail-Adresse und
          Passwort, per Anmeldelink an ein bestehendes Konto oder über Google.
        </li>
        <li>
          Wer einen Workspace anlegt, wird dessen Owner und handelt für den Kunden. Owner und Admins
          laden Mitglieder ein, vergeben Rollen, können den Beitritt über die eigene Firmen-Domain
          erlauben und schalten Funktionen wie die KI ein oder aus.
        </li>
        <li>
          Der Kunde sorgt dafür, dass nur berechtigte Personen Zugang erhalten, und hält Passwörter,
          Anmeldelinks, Einladungs- und Share-Links sowie hinterlegte API-Schlüssel geheim.
        </li>
      </ul>

      <h2>4. Gäste über Share-Links</h2>
      <ul>
        <li>
          Berechtigte Mitglieder können für ein Board Share-Links erstellen – zum Ansehen,
          Kommentieren oder Bearbeiten. Wer einen solchen Link hat, kann das Board ohne eigenes
          Konto als Gast öffnen, live mitverfolgen und im Rahmen der Rolle des Links mitarbeiten.
        </li>
        <li>
          Der Kunde entscheidet, an wen er Share-Links weitergibt, und ist für das Verhalten seiner
          Gäste verantwortlich wie für das seiner Mitglieder. Gäste werden durch die Nutzung nicht
          Vertragspartner. Share-Links lassen sich jederzeit widerrufen; ein widerrufener Link
          öffnet das Board nicht mehr.
        </li>
      </ul>

      <h2>5. KI-Funktionen (wytAI)</h2>
      <ul>
        <li>
          Die KI-Funktionen sind ausgeschaltet. Ein Admin kann sie für einen Workspace einschalten;
          dazu hinterlegt er einen eigenen API-Schlüssel des Anbieters Anthropic. Die Nutzung von
          Anthropic erfolgt über das Konto des Kunden, zu dessen Bedingungen und auf dessen Kosten;
          der Vertrag darüber besteht zwischen dem Kunden und Anthropic.
        </li>
        <li>
          Bei einer Anfrage reichen wir nur den eingegebenen Text und die Texte der ausgewählten
          Formen an Anthropic weiter und übernehmen die Antwort auf das Board. Welche Inhalte dabei
          übermittelt werden, entscheidet der Kunde bzw. die anfragende Person; der Kunde ist dafür
          verantwortlich, dass er diese Inhalte an Anthropic übermitteln darf.
        </li>
        <li>
          KI-Ergebnisse können unvollständig oder falsch sein. Der Kunde prüft sie, bevor er sie
          verwendet. Für die Verfügbarkeit des Dienstes von Anthropic und für die Inhalte der
          Ergebnisse sind wir nicht verantwortlich.
        </li>
      </ul>

      <h2>6. Pflichten des Kunden</h2>
      <p>
        Der Kunde ist für die Inhalte in seinem Workspace und auf seinen Boards verantwortlich. Er
        stellt keine rechtswidrigen Inhalte ein, verletzt keine Rechte Dritter (insbesondere an
        hochgeladenen Bildern), lädt keine Schadsoftware hoch und nutzt den Dienst nicht in einer
        Weise, die seinen Betrieb gefährdet (z. B. automatisierte Massenanfragen oder das Umgehen
        technischer Grenzen). Bei schweren Verstößen dürfen wir einen Workspace vorübergehend
        sperren; wir informieren den Owner darüber.
      </p>

      <h2>7. Daten, Export und Datenschutz</h2>
      <ul>
        <li>
          Die Inhalte im Workspace gehören dem Kunden. Wir nutzen sie nur, um den Dienst zu
          erbringen.
        </li>
        <li>
          Boards lassen sich jederzeit in den in der Anwendung angebotenen Formaten exportieren (z.
          B. als Bild oder als Sicherungsdatei).
        </li>
        <li>
          Für personenbezogene Daten in Workspaces verarbeiten wir als Auftragsverarbeiter; es gilt
          der <Link href="/avv">Auftragsverarbeitungsvertrag</Link>, der Bestandteil dieser
          Bedingungen ist. Im Übrigen gilt die <Link href="/datenschutz">Datenschutzerklärung</Link>
          .
        </li>
      </ul>

      <h2>8. Laufzeit und Beendigung</h2>
      <ul>
        <li>
          Die Nutzung läuft auf unbestimmte Zeit. Der Kunde kann sie jederzeit beenden. Solange es
          dafür in der Anwendung keine eigene Funktion gibt, löschen wir einen Workspace auf
          Anforderung seines Owners per E-Mail an {mail} unverzüglich; ebenso ein Konto auf
          Anforderung der Person, der es gehört.
        </li>
        <li>
          Wir können den Dienst mit einer Frist von drei Monaten ganz oder für einen Kunden beenden;
          der Kunde kann seine Boards bis dahin exportieren. Das Recht zur fristlosen Kündigung aus
          wichtigem Grund bleibt unberührt.
        </li>
        <li>
          Gelöschte Boards liegen zunächst im Papierkorb und werden nach{" "}
          {TECH_LIMITS.trashRetentionDays} Tagen endgültig gelöscht. Nach dem Löschen eines
          Workspaces sind seine Inhalte sofort aus der laufenden Anwendung entfernt; in
          Sicherungskopien verbleiben sie, bis diese turnusgemäß überschrieben werden.
        </li>
      </ul>

      <h2>9. Haftung</h2>
      <p>
        Da der kostenlose Tarif unentgeltlich ist, haften wir dort nur für Vorsatz und grobe
        Fahrlässigkeit. Diese Beschränkung gilt nicht bei der Verletzung von Leben, Körper oder
        Gesundheit, bei arglistig verschwiegenen Mängeln und soweit eine Haftung nach dem
        Produkthaftungsgesetz zwingend ist. Für kostenpflichtige Tarife gelten die mit ihrer Buchung
        vereinbarten Regeln. Der Kunde ist dafür verantwortlich, wichtige Boards regelmäßig zu
        exportieren.
      </p>

      <h2>10. Änderungen dieser Bedingungen</h2>
      <p>
        Änderungen teilen wir dem Owner jedes Workspaces mindestens sechs Wochen vor Inkrafttreten
        per E-Mail mit. Widerspricht der Kunde nicht bis dahin, gelten sie als angenommen; auf diese
        Folge weisen wir in der Mitteilung hin. Widerspricht er, können beide Seiten die Nutzung
        beenden.
      </p>

      <h2>11. Schlussbestimmungen</h2>
      <p>
        Es gilt deutsches Recht unter Ausschluss des UN-Kaufrechts. Gerichtsstand ist Hamburg,
        soweit der Kunde Kaufmann, juristische Person des öffentlichen Rechts oder
        öffentlich-rechtliches Sondervermögen ist. Sollte eine Bestimmung unwirksam sein, bleibt der
        Rest wirksam.
      </p>
    </LegalPage>
  );
}
