import Link from "next/link";
import { t } from "@/i18n";

/** Links auf Impressum und Datenschutz – auf jeder öffentlichen Seite erreichbar (§ 5 DDG). */
export function LegalLinks({ className = "" }: { className?: string }) {
  return (
    <nav aria-label={t("legal.nav.label")} className={`flex gap-4 text-sm text-text-muted ${className}`}>
      <Link href="/impressum" className="hover:text-text hover:underline">
        {t("legal.nav.imprint")}
      </Link>
      <Link href="/datenschutz" className="hover:text-text hover:underline">
        {t("legal.nav.privacy")}
      </Link>
    </nav>
  );
}
