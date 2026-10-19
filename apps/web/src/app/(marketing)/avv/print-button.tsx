"use client";

import { useT } from "@/i18n/client";
import { ui } from "@/components/ui";

/** Druckt die Seite (bzw. speichert sie über den Druckdialog als PDF). */
export function PrintButton() {
  const t = useT();
  return (
    <button
      type="button"
      className={`mb-4 print:hidden ${ui.buttonSecondary}`}
      onClick={() => window.print()}
    >
      {t("legal.print")}
    </button>
  );
}
