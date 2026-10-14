import type { Metadata } from "next";
import { TECH_LIMITS } from "@wytboard/shared";
import { DraftNotice } from "@/components/marketing/draft-notice";
import { LegalPage } from "@/components/marketing/legal-page";
import { OPERATOR } from "@/lib/operator";

export const metadata: Metadata = {
  title: "Allgemeine Geschäftsbedingungen",
  alternates: { canonical: "/agb" },
};

// ENTWURF (Sprint 7b) – noch NICHT anwaltlich geprüft. Offene Punkte: docs/RECHT-OFFENE-FRAGEN.md.
// Preise und Zahlung werden mit Sprint 8 (Stripe) konkret; bis dahin gibt es nur den kostenlosen Tarif.
export default function AgbPage() {
  const mail = <a href={`mailto:${OPERATOR.email}`}>{OPERATOR.email}</a>;
  return (
    <LegalPage>
      <h1>Allgemeine Geschäftsbedingungen</h1>
      <DraftNotice />
      <p className="text-sm text-text-muted">Stand: 14. Oktober 2026</p>

      <h2>§ 1 Geltungsbereich und Anbieter</h2>
      <p>
        Diese Bedingungen gelten für die Nutzung des Online-Whiteboards „wytboard“ unter
        wytboard.com und app.wytboard.com. Anbieter ist die {OPERATOR.name}, {OPERATOR.street},{" "}
        {OPERATOR.city} („Anbieter“). Kunden sind Personen und Unternehmen, die ein Konto anlegen
        („Kunde“). Die Bedingungen richten sich an Unternehmer (§ 14 BGB) wie an Verbraucher (§ 13
        BGB); Regeln nur für Verbraucher sind als solche gekennzeichnet. Abweichende Bedingungen des
        Kunden gelten nur, wenn der Anbieter ihnen ausdrücklich zustimmt.
      </p>

      <h2>§ 2 Vertragsschluss und Konto</h2>
      <p>
        Der Vertrag über den kostenlosen Tarif kommt mit der Anmeldung (Anmeldelink per E-Mail oder
        Google-Konto) und dem Anlegen eines Kontos zustande. Kostenpflichtige Tarife werden über den
        Bestellvorgang in der Anwendung gebucht; der Vertrag kommt mit der Bestätigung der
        Bestellung zustande. Der Kunde macht bei der Anmeldung wahre Angaben, schützt seine
        Zugangsdaten (insbesondere sein E-Mail-Postfach) und informiert den Anbieter, wenn er einen
        Missbrauch seines Kontos vermutet. Personen unter 16 Jahren dürfen nur mit Zustimmung der
        Erziehungsberechtigten ein Konto anlegen.
      </p>

      <h2>§ 3 Leistungen</h2>
      <p>
        wytboard ist ein Online-Whiteboard, auf dem mehrere Personen gleichzeitig an Boards
        arbeiten. Der Leistungsumfang der Tarife (u. a. Zahl der bearbeitbaren Boards, Aufbewahrung
        von Versionen, Export, Share-Links mit Passwort) ergibt sich aus der Tarifübersicht auf
        wytboard.com bzw. in der Anwendung zum Zeitpunkt der Buchung. Der Anbieter entwickelt
        wytboard laufend weiter und darf Funktionen ändern, sofern die vereinbarten Kernleistungen
        des gebuchten Tarifs erhalten bleiben und die Änderung für den Kunden zumutbar ist.
      </p>
      <p>
        Der Anbieter bemüht sich um eine hohe Verfügbarkeit, schuldet für den kostenlosen Tarif aber
        keine bestimmte Verfügbarkeit. Wartungsarbeiten kündigt er nach Möglichkeit vorher an. Eine
        Verfügbarkeitszusage für kostenpflichtige Tarife wird, falls angeboten, gesondert
        vereinbart.
      </p>

      <h2>§ 4 Workspaces, Mitglieder und Gäste</h2>
      <p>
        Boards liegen in Workspaces. Wer einen Workspace anlegt, ist dessen Inhaber und entscheidet
        über Mitglieder, Rollen, Share-Links und Funktionen wie die KI. Über einen Share-Link können
        Gäste ohne eigenes Konto ein Board ansehen oder bearbeiten, je nach Einstellung des Links.
        Der Inhaber ist dafür verantwortlich, wem er Zugang gibt; der Anbieter kann nicht prüfen, an
        wen ein Link weitergegeben wird.
      </p>

      <h2>§ 5 Inhalte und Nutzungsrechte</h2>
      <p>
        Inhalte, die der Kunde, seine Mitglieder oder Gäste auf Boards einstellen, bleiben deren
        Eigentum. Der Kunde räumt dem Anbieter nur die Rechte ein, die für den Betrieb nötig sind:
        Inhalte speichern, sichern, darstellen, an berechtigte Personen ausliefern und exportieren.
        Der Anbieter wertet Inhalte nicht für eigene Zwecke aus und nutzt sie nicht zum Training von
        KI-Modellen.
      </p>
      <p>
        Der Kunde stellt sicher, dass er die nötigen Rechte an eingestellten Inhalten hat und dass
        sie nicht gegen Gesetze oder Rechte Dritter verstoßen. Unzulässig sind insbesondere
        rechtswidrige, beleidigende oder jugendgefährdende Inhalte, Schadsoftware, Angriffe auf die
        Anwendung, das automatisierte Auslesen außerhalb vorgesehener Schnittstellen und eine
        Nutzung, die den Betrieb für andere beeinträchtigt (z. B. durch übermäßige Last).
        Hochgeladene Dateien dürfen höchstens {Math.round(TECH_LIMITS.assetMaxBytes / 1024 / 1024)}{" "}
        MB groß sein.
      </p>
      <p>
        Bei Hinweisen auf rechtswidrige Inhalte kann der Anbieter diese nach Prüfung sperren oder
        entfernen und den Kunden informieren. Bei schweren oder wiederholten Verstößen kann er das
        Konto sperren.
      </p>

      <h2>§ 6 KI-Funktionen</h2>
      <p>
        Die KI-Funktionen sind nur nutzbar, wenn ein Admin des Workspaces sie einschaltet und einen
        eigenen API-Schlüssel des Anbieters Anthropic hinterlegt. Die Anfragen laufen über dieses
        Anthropic-Konto; Kosten und Bedingungen richten sich nach dem Vertrag des Kunden mit
        Anthropic. KI-Ergebnisse können unvollständig oder fehlerhaft sein; der Kunde prüft sie vor
        der Verwendung. Der Anbieter darf die Zahl der KI-Anfragen begrenzen, um versehentliche
        Kosten und Missbrauch zu verhindern.
      </p>

      <h2>§ 7 Preise und Zahlung</h2>
      <p>
        Der kostenlose Tarif ist dauerhaft kostenfrei. Für kostenpflichtige Tarife gelten die bei
        der Buchung angezeigten Preise – für Unternehmer zuzüglich, für Verbraucher einschließlich
        der gesetzlichen Umsatzsteuer. Gezahlt wird im Voraus für den gewählten Abrechnungszeitraum
        (monatlich oder jährlich) über den Zahlungsdienstleister Stripe. Rechnungen stellt der
        Anbieter elektronisch bereit. Preisänderungen kündigt der Anbieter mindestens sechs Wochen
        vor Beginn des nächsten Abrechnungszeitraums an; der Kunde kann bis dahin kündigen.
      </p>

      <h2>§ 8 Laufzeit und Kündigung</h2>
      <p>
        Der kostenlose Tarif läuft unbefristet und kann jederzeit beendet werden. Kostenpflichtige
        Tarife verlängern sich um den gebuchten Abrechnungszeitraum, wenn sie nicht vorher gekündigt
        werden; Verbraucher können einen verlängerten Vertrag jederzeit mit einer Frist von einem
        Monat kündigen. Die Kündigung ist in der Anwendung oder per E-Mail an {mail} möglich. Nach
        dem Ende eines kostenpflichtigen Tarifs wird der Workspace auf den kostenlosen Tarif
        umgestellt; Boards über dessen Grenzen bleiben lesbar, aber nicht bearbeitbar. Das Recht zur
        Kündigung aus wichtigem Grund bleibt unberührt.
      </p>

      <h2>§ 9 Export und Löschung</h2>
      <p>
        Der Kunde kann Boards jederzeit als Bild exportieren, je nach Tarif auch als PDF. Gelöschte
        Boards kommen zunächst in den Papierkorb und können dort {TECH_LIMITS.trashRetentionDays}{" "}
        Tage lang wiederhergestellt werden; danach werden sie endgültig gelöscht. Auf Wunsch löscht
        der Anbieter das Konto und alle Workspaces, deren alleiniger Inhaber der Kunde ist,
        vollständig (Anfrage an {mail}). In Sicherungskopien können Daten danach noch für begrenzte
        Zeit enthalten sein.
      </p>

      <h2>§ 10 Widerrufsrecht für Verbraucher</h2>
      <p>
        Verbraucher haben bei kostenpflichtigen Tarifen ein gesetzliches Widerrufsrecht von 14 Tagen
        ab Vertragsschluss. Widerrufsbelehrung und Muster-Widerrufsformular werden im Bestellvorgang
        angezeigt und mit der Bestellbestätigung per E-Mail zugesandt. Verlangt der Verbraucher
        ausdrücklich, dass die Leistung vor Ablauf der Widerrufsfrist beginnt, zahlt er im Fall des
        Widerrufs einen anteiligen Betrag für die bis dahin erbrachte Leistung.
      </p>

      <h2>§ 11 Haftung</h2>
      <p>
        Der Anbieter haftet unbeschränkt bei Vorsatz und grober Fahrlässigkeit, bei Verletzung von
        Leben, Körper oder Gesundheit, nach dem Produkthaftungsgesetz und soweit er eine Garantie
        übernommen hat. Bei leicht fahrlässiger Verletzung einer wesentlichen Vertragspflicht –
        einer Pflicht, deren Erfüllung die ordnungsgemäße Durchführung des Vertrags erst ermöglicht
        und auf deren Einhaltung der Kunde regelmäßig vertrauen darf – ist die Haftung auf den
        vertragstypischen, vorhersehbaren Schaden begrenzt. Im Übrigen ist die Haftung für leichte
        Fahrlässigkeit ausgeschlossen. Für den kostenlosen Tarif haftet der Anbieter außerhalb der
        Fälle des ersten Satzes nur für Vorsatz und grobe Fahrlässigkeit. Der Kunde ist dafür
        verantwortlich, wichtige Inhalte regelmäßig zu exportieren.
      </p>

      <h2>§ 12 Datenschutz</h2>
      <p>
        Wie der Anbieter personenbezogene Daten verarbeitet, steht in der{" "}
        <a href="/datenschutz">Datenschutzerklärung</a>. Soweit der Anbieter Daten im Auftrag des
        Kunden verarbeitet (Inhalte von Workspaces und Boards), gilt der{" "}
        <a href="/avv">Vertrag zur Auftragsverarbeitung</a>; er wird Teil des Vertrags, wenn der
        Kunde Unternehmer ist.
      </p>

      <h2>§ 13 Änderungen dieser Bedingungen</h2>
      <p>
        Der Anbieter kann diese Bedingungen mit Wirkung für die Zukunft ändern, wenn dafür ein
        sachlicher Grund besteht (z. B. neue Funktionen oder geänderte Rechtslage) und der Kunde
        dadurch nicht unangemessen benachteiligt wird. Änderungen teilt er mindestens sechs Wochen
        vorher per E-Mail mit. Widerspricht der Kunde nicht bis zum Inkrafttreten, gelten die
        Änderungen als angenommen; darauf weist der Anbieter in der Mitteilung hin. Bei Widerspruch
        können beide Seiten den Vertrag zum Inkrafttreten der Änderung kündigen. Änderungen an
        Hauptleistungen und Preisen brauchen die ausdrückliche Zustimmung des Kunden.
      </p>

      <h2>§ 14 Schlussbestimmungen</h2>
      <p>
        Es gilt das Recht der Bundesrepublik Deutschland unter Ausschluss des UN-Kaufrechts. Bei
        Verbrauchern gilt diese Rechtswahl nur, soweit ihnen dadurch nicht der Schutz zwingender
        Vorschriften ihres Aufenthaltsstaats entzogen wird. Ist der Kunde Kaufmann, juristische
        Person des öffentlichen Rechts oder öffentlich-rechtliches Sondervermögen, ist Gerichtsstand
        Hamburg. Ist eine Bestimmung unwirksam, bleibt der Vertrag im Übrigen wirksam.
      </p>
    </LegalPage>
  );
}
