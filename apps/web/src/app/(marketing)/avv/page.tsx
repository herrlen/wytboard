import type { Metadata } from "next";
import { TECH_LIMITS } from "@wytboard/shared";
import { LegalPage } from "@/components/marketing/legal-page";
import { OPERATOR } from "@/lib/operator";
import { PrintButton } from "./print-button";

export const metadata: Metadata = {
  title: "Auftragsverarbeitungsvertrag",
  alternates: { canonical: "/avv" },
};

const STORAGE_GB = TECH_LIMITS.workspaceStorageMaxBytes / 1024 ** 3;
const ASSET_MB = TECH_LIMITS.assetMaxBytes / 1024 ** 2;

// ENTWURF – anwaltlich prüfen. Aufbau nach dem geprüften AVV von inhouseticket (10.10.2026), für
// wytboard neu geschrieben. Anlage 1 beschreibt, was Code und Betrieb tatsächlich tun (ADR-004
// Härtung, ADR-005 Registrierung, lib/crypto.ts, rate-limit.ts, docs/DEPLOYMENT.md §7) – bei
// Änderungen mitziehen, vor allem nach den eigenen Sicherungen aus Sprint 9.
// Offene Fragen für die Prüfung: (1) Anthropic mit dem Schlüssel des Kunden als dessen eigener
// Auftragsverarbeiter statt als unser Unterauftragsverarbeiter (Ziffer 5) – trägt das, auch für die
// Übermittlung in die USA? Gilt dasselbe für den Zugriff über den MCP-Server (ADR-008)? (2) Löschung des Workspaces nur auf Anforderung per E-Mail (Ziffer 6).
// (3) Frist für Sicherungskopien fehlt, bis pg_dump mit fester Aufbewahrung läuft.
// (4) Gäste über Share-Links als Betroffene ohne eigenes Vertragsverhältnis.
export default function AvvPage() {
  return (
    <LegalPage>
      <h1>Auftragsverarbeitungsvertrag (AVV)</h1>
      <p className="text-sm text-text-muted">nach Art. 28 DSGVO · Stand: 19. Oktober 2026</p>
      <PrintButton />

      <p>
        zwischen dem Kunden, der einen Workspace auf wytboard nutzt („Verantwortlicher“), und{" "}
        {OPERATOR.name}, Inhaber {OPERATOR.owner}, {OPERATOR.street}, {OPERATOR.city}
        („Auftragsverarbeiter“). Der Vertrag gilt mit dem Anlegen eines Workspaces als geschlossen
        und endet mit dessen Löschung.
      </p>

      <h2>1. Gegenstand, Art und Zweck</h2>
      <p>
        Der Auftragsverarbeiter betreibt für den Verantwortlichen das Online-Whiteboard wytboard:
        Speichern, Anzeigen, Ändern, Exportieren und Löschen der Boards und übrigen Inhalte des
        Workspaces; Weiterreichen von Änderungen, Mauszeigern und Auswahl in Echtzeit zwischen
        allen, die ein Board geöffnet haben (Mitglieder und Gäste über Share-Links); Speichern von
        Versionen; Versand von Einladungen, Erwähnungen und Hinweisen per E-Mail; auf Weisung des
        Verantwortlichen das Weiterreichen von KI-Anfragen an Anthropic (Ziffer 5).
      </p>

      <h2>2. Daten und betroffene Personen</h2>
      <ul>
        <li>
          <strong>Betroffene:</strong> Mitglieder und eingeladene Personen des Workspaces; Gäste,
          die ein Board über einen Share-Link öffnen; Personen, die in Inhalten der Boards oder in
          Kommentaren genannt werden.
        </li>
        <li>
          <strong>Daten:</strong> Name, E-Mail-Adresse, Rollen und Mitgliedschaften; Inhalte der
          Boards (Stickies, Texte, Formen, Pfeile, Zeichnungen, Frames, hochgeladene Bilder),
          Vorschaubilder, Versionen und eigene Vorlagen; Kommentare samt Verfasser oder Gastname,
          Erwähnungen; Einladungen und Share-Links; Live-Angaben (Name, Farbe, Mauszeiger, Auswahl –
          nur weitergereicht, nicht gespeichert); Kennung von Gästen; technische Daten der Anmeldung
          (Passwort nur als Hash, Sitzungen mit IP-Adresse und Browser-Kennung); Nutzungszähler je
          Workspace (Speicher, Umfang der KI-Nutzung).
        </li>
        <li>
          Besondere Kategorien (Art. 9 DSGVO) sind nicht vorgesehen; der Verantwortliche stellt
          sicher, dass solche Daten nicht eingegeben werden.
        </li>
      </ul>

      <h2>3. Weisungen</h2>
      <p>
        Der Auftragsverarbeiter verarbeitet die Daten nur auf dokumentierte Weisung des
        Verantwortlichen. Weisungen sind die Nutzung der Anwendung durch berechtigte Mitglieder –
        einschließlich Einstellungen wie Share-Links, Domain-Beitritt und KI – sowie Anweisungen per
        E-Mail an {OPERATOR.email}. Hält der Auftragsverarbeiter eine Weisung für rechtswidrig,
        teilt er das unverzüglich mit.
      </p>

      <h2>4. Pflichten des Auftragsverarbeiters</h2>
      <ul>
        <li>Personen mit Zugang zu den Daten sind zur Vertraulichkeit verpflichtet.</li>
        <li>
          Er trifft die technischen und organisatorischen Maßnahmen nach Anlage 1 und passt sie dem
          Stand der Technik an, ohne das Schutzniveau zu senken.
        </li>
        <li>
          Er unterstützt den Verantwortlichen bei Anfragen Betroffener (Art. 15–22 DSGVO),
          insbesondere durch Export und Löschung, sowie bei den Pflichten nach Art. 32–36 DSGVO.
        </li>
        <li>
          Verletzungen des Schutzes personenbezogener Daten meldet er unverzüglich, spätestens
          innerhalb von 48 Stunden nach Kenntnis, an den Owner des Workspaces.
        </li>
        <li>
          Er stellt die zum Nachweis nötigen Informationen bereit und ermöglicht Überprüfungen nach
          angemessener Ankündigung; bevorzugt durch schriftliche Auskunft.
        </li>
      </ul>

      <h2>5. Unterauftragsverarbeiter und KI</h2>
      <p>Der Verantwortliche stimmt dem Einsatz folgender Unterauftragsverarbeiter zu:</p>
      <ul>
        <li>
          Mittwald CM Service GmbH &amp; Co. KG, Königsberger Straße 4–6, 32339 Espelkamp – Hosting
          der Anwendung, des Live-Servers und der Datenbank, Speicherung hochgeladener Bilder,
          Sicherungskopien, E-Mail-Versand; Rechenzentrum in Deutschland.
        </li>
      </ul>
      <p>
        Über neue oder geänderte Unterauftragsverarbeiter informiert der Auftragsverarbeiter
        mindestens vier Wochen vorher per E-Mail; der Verantwortliche kann aus wichtigem Grund
        widersprechen und den Workspace löschen lassen. Der Auftragsverarbeiter selbst übermittelt
        keine Daten in Drittländer.
      </p>
      <p>
        <strong>KI (wytAI):</strong> Schaltet ein Admin die KI für den Workspace ein und hinterlegt
        einen eigenen API-Schlüssel von Anthropic, reicht der Auftragsverarbeiter bei jeder Anfrage
        den eingegebenen Text und die Texte der ausgewählten Formen mit diesem Schlüssel an
        Anthropic PBC (USA) weiter – keine Namen, E-Mail-Adressen, Autor-Angaben oder Bilder. Das
        geschieht nur auf diese Weisung des Verantwortlichen. Anthropic ist dabei kein
        Unterauftragsverarbeiter des Auftragsverarbeiters: Die Verarbeitung bei Anthropic richtet
        sich nach dem Vertrag zwischen dem Verantwortlichen und Anthropic, der auch die Übermittlung
        in die USA regelt. Der Verantwortliche kann die KI jederzeit ausschalten oder den Schlüssel
        entfernen.
      </p>
      <p>
        <strong>Zugriff über den MCP-Server (Claude):</strong> Verbindet der Verantwortliche bzw.
        eine von ihm berechtigte Person ein eigenes Claude (claude.ai, Claude Desktop, Claude Code)
        über die Verbindung „Claude“ des Workspaces (Anmeldung mit Zustimmung oder API-Token), liest
        und schreibt dieses Programm Boards des Workspaces mit den Rechten der verbundenen Person.
        Der Auftragsverarbeiter liefert die angefragten Inhalte nur auf diese Weisung an das
        Programm des Verantwortlichen aus und ruft selbst keine KI auf. Anthropic ist auch hier kein
        Unterauftragsverarbeiter des Auftragsverarbeiters, sondern ein vom Verantwortlichen
        gewählter Dienst. Verbindungen und Tokens lassen sich in der Anwendung jederzeit trennen
        bzw. widerrufen; Tokens liegen nur als Hash vor, ein Protokoll je Zugriff enthält keine
        Inhalte.
      </p>

      <h2>6. Löschung und Rückgabe</h2>
      <p>
        Der Verantwortliche kann Boards jederzeit in den angebotenen Formaten exportieren. Gelöschte
        Boards liegen {TECH_LIMITS.trashRetentionDays} Tage im Papierkorb und werden dann endgültig
        gelöscht. Einen Workspace löscht der Auftragsverarbeiter auf Anforderung des Owners per
        E-Mail unverzüglich mit allen Inhalten (Boards, Versionen, Kommentare, Bilder, Share-Links,
        Einladungen). Aus der laufenden Anwendung sind die Daten damit sofort entfernt; in
        Sicherungskopien verbleiben sie, bis diese turnusgemäß überschrieben werden.
      </p>

      <h2>Anlage 1: Technische und organisatorische Maßnahmen</h2>
      <ul>
        <li>
          <strong>Standort:</strong> Betrieb ausschließlich in einem Rechenzentrum in Deutschland
          (mittwald); dessen Maßnahmen zur physischen Sicherheit gelten ergänzend.
        </li>
        <li>
          <strong>Mandantentrennung:</strong> Jede Datenbankabfrage ist auf den Workspace
          beschränkt; Rechte werden auf dem Server geprüft – auch vom Live-Server beim Verbinden und
          erneut, wenn sich eine Rolle ändert. Share-Links gelten nur für ein Board und nur in ihrer
          Rolle (Ansehen, Kommentieren, Bearbeiten); gesperrte Workspaces und widerrufene Links
          öffnen nichts.
        </li>
        <li>
          <strong>Zugang:</strong> Konten entstehen erst nach Bestätigung der E-Mail-Adresse mit dem
          bei der Registrierung gewählten Passwort (mindestens 10 Zeichen) oder über Google;
          Anmeldelinks gibt es nur für bestehende Konten, einmalig und 15 Minuten gültig; ein Konto
          ohne Passwort muss zuerst eines festlegen; Zurücksetzen nur per einmaligem, 30 Minuten
          gültigem Link, danach sind alle Sitzungen beendet; Rollen im Workspace (Owner, Admin,
          Mitglied) und je Board; Begrenzung von Anfragen je IP-Adresse sowie von Anmeldeversuchen
          und Mails je E-Mail-Adresse (pseudonymisiert als HMAC der Adresse, nur im Arbeitsspeicher,
          höchstens 15 Minuten).
        </li>
        <li>
          <strong>Geheimnisse:</strong> Passwörter nur als Argon2id-Hash mit zufälligem Salt;
          Anmelde-, Registrierungs-, Rücksetz-, Einladungs- und Share-Link-Codes nur als Hash; die
          API-Schlüssel für die KI verschlüsselt (AES-256-GCM, an den Workspace gebunden, Schlüssel
          nur in der Betriebsumgebung) und nach dem Speichern nicht mehr angezeigt; Zugangstickets
          zum Live-Server signiert, 60 Sekunden gültig und einmal nutzbar; Gast-Kennungen signiert.
        </li>
        <li>
          <strong>Übertragung:</strong> ausschließlich verschlüsselt (HTTPS, WSS);
          Sicherheits-Header und eine Content-Security-Policy mit Nonce gegen eingeschleuste
          Skripte; Prüfung der Herkunft bei schreibenden Anfragen.
        </li>
        <li>
          <strong>Eingaben:</strong> Prüfung aller Eingaben auf dem Server; Bilder werden am
          Dateiinhalt erkannt (PNG, JPEG, GIF, WebP, kein SVG), höchstens {ASSET_MB} MB je Datei und{" "}
          {STORAGE_GB} GB je Workspace; Größen- und Nachrichtengrenzen im Live-Server; Inhalte
          werden ohne ausführbares HTML dargestellt.
        </li>
        <li>
          <strong>Datensparsamkeit:</strong> Betriebsmeldungen (Logs) enthalten nur interne
          Kennungen und Anzahlen, keine E-Mail-Adressen, Passwörter, Tokens oder Board-Inhalte;
          Live-Angaben werden nicht gespeichert; KI-Anfragen enthalten nur Texte, keine Namen,
          Adressen oder Bilder.
        </li>
        <li>
          <strong>Verfügbarkeit:</strong> Sicherung über das Projekt-Backup des Hosters; eine eigene
          tägliche Sicherung der Datenbank (konsistenter Dump) mit dokumentiertem
          Wiederherstellungstest ist in Vorbereitung. Live-Sitzungen verbinden sich nach
          Unterbrechungen selbst neu.
        </li>
        <li>
          <strong>Betrieb:</strong> Änderungen werden vor dem Ausrollen automatisch getestet;
          administrativer Zugang nur für Personen des Auftragsverarbeiters; die Betreiberübersicht
          zeigt nur Kennzahlen und Kontaktdaten der Owner, keine Inhalte; Sperren und Löschen werden
          nur mit internen Kennungen protokolliert.
        </li>
      </ul>
    </LegalPage>
  );
}
