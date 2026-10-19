import { getT } from "@/i18n/server";
import { marketingUrl } from "@/lib/urls";

/** Kleine Rechts-Links für die App (Login, Workspace) – Seiten liegen auf der Marketing-Domain. */
export async function LegalLinks({ className = "" }: { className?: string }) {
  const t = await getT();
  return (
    <nav
      aria-label={t("legal.label")}
      className={`flex gap-4 text-xs text-text-muted ${className}`}
    >
      <a href={marketingUrl("/impressum")} className="hover:text-text">
        {t("legal.imprint")}
      </a>
      <a href={marketingUrl("/datenschutz")} className="hover:text-text">
        {t("legal.privacy")}
      </a>
      <a href={marketingUrl("/agb")} className="hover:text-text">
        {t("legal.terms")}
      </a>
    </nav>
  );
}
