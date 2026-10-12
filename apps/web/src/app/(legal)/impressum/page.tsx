import type { Metadata } from "next";
import { t } from "@/i18n";
import { LegalSection } from "../legal-section";

export const metadata: Metadata = { title: t("legal.imprint.metaTitle") };

export default function ImpressumPage() {
  return (
    <>
      <h1 className="text-3xl font-semibold tracking-tight">{t("legal.imprint.title")}</h1>
      <LegalSection title={t("legal.imprint.basisTitle")}>{t("legal.imprint.provider")}</LegalSection>
      <LegalSection title={t("legal.imprint.contactTitle")}>{t("legal.imprint.contact")}</LegalSection>
      <LegalSection title={t("legal.imprint.registerTitle")}>{t("legal.imprint.register")}</LegalSection>
      <LegalSection title={t("legal.imprint.vatTitle")}>{t("legal.imprint.vat")}</LegalSection>
      <LegalSection title={t("legal.imprint.responsibleTitle")}>
        {t("legal.imprint.responsible")}
      </LegalSection>
      <LegalSection title={t("legal.imprint.disputeTitle")}>{t("legal.imprint.dispute")}</LegalSection>
      <LegalSection title={t("legal.imprint.contentTitle")}>{t("legal.imprint.content")}</LegalSection>
      <p className="text-sm text-text-muted">{t("legal.asOf")}</p>
    </>
  );
}
