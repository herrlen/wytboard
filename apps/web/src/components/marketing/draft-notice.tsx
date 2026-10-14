import { t } from "@/i18n";

/** Hinweis über Rechtstexten, die noch nicht anwaltlich geprüft sind (AGB, AVV). */
export function DraftNotice() {
  return (
    <p
      role="note"
      className="rounded-ui border border-brand bg-surface-muted px-4 py-3 text-sm font-medium"
    >
      {t("legal.draft")}
    </p>
  );
}
