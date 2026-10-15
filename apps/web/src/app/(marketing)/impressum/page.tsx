import type { Metadata } from "next";
import { LegalPage } from "@/components/marketing/legal-page";
import { OPERATOR } from "@/lib/operator";

export const metadata: Metadata = { title: "Impressum", alternates: { canonical: "/impressum" } };

export default function ImpressumPage() {
  return (
    <LegalPage>
      <h1>Impressum</h1>
      <h2>Angaben gemäß § 5 DDG</h2>
      <p>
        {OPERATOR.name}
        <br />
        {OPERATOR.street}
        <br />
        {OPERATOR.city}
      </p>
      <p>Inhaber: {OPERATOR.owner}</p>

      <h2>Kontakt</h2>
      <p>
        E-Mail: <a href={`mailto:${OPERATOR.email}`}>{OPERATOR.email}</a>
      </p>

      <h2>Eintragung im Handelsregister</h2>
      <p>
        Registergericht: {OPERATOR.registerCourt}
        <br />
        Registernummer: {OPERATOR.registerNumber}
      </p>

      <h2>Umsatzsteuer-Identifikationsnummer</h2>
      <p>Umsatzsteuer-Identifikationsnummer gemäß § 27 a Umsatzsteuergesetz: {OPERATOR.vatId}</p>

      <h2>Verantwortlich für den Inhalt nach § 18 Abs. 2 MStV</h2>
      <p>
        {OPERATOR.owner}
        <br />
        {OPERATOR.street}
        <br />
        {OPERATOR.city}
      </p>

      {/* Kein Hinweis auf die EU-OS-Plattform: Sie wurde am 20.07.2025 eingestellt
          (VO (EU) 524/2013 aufgehoben); ein Link darauf kann irreführen. */}
      <h2>Verbraucherstreitbeilegung / Universalschlichtungsstelle</h2>
      <p>
        Zur Teilnahme an einem Streitbeilegungsverfahren vor einer Verbraucherschlichtungsstelle
        sind wir nicht verpflichtet und nicht bereit.
      </p>
    </LegalPage>
  );
}
