import type { Metadata } from "next";
import { t } from "@/i18n";
import { LegalSection } from "../legal-section";

export const metadata: Metadata = { title: t("legal.privacy.metaTitle") };

const SECTIONS = [
  "controller",
  "hosting",
  "account",
  "google",
  "boards",
  "cookies",
  "retention",
  "rights",
  "complaint",
] as const;

export default function DatenschutzPage() {
  return (
    <>
      <h1 className="text-3xl font-semibold tracking-tight">{t("legal.privacy.title")}</h1>
      <p className="text-text-muted">{t("legal.privacy.intro")}</p>
      {SECTIONS.map((key) => (
        <LegalSection key={key} title={t(`legal.privacy.${key}Title`)}>
          {t(`legal.privacy.${key}`)}
        </LegalSection>
      ))}
      <p className="text-sm text-text-muted">{t("legal.asOf")}</p>
    </>
  );
}
