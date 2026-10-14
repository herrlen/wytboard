import { t, type MessageKey } from "@/i18n";
import { marketingUrl } from "@/lib/urls";

/** Rechtstexte auf der Marketing-Domain – für App-Links und Marketing-Footer. */
export const LEGAL_PAGES: ReadonlyArray<readonly [path: string, label: MessageKey]> = [
  ["/impressum", "legal.imprint"],
  ["/datenschutz", "legal.privacy"],
  ["/agb", "legal.terms"],
  ["/avv", "legal.dpa"],
];

/** Kleine Rechts-Links für die App (Login, Workspace) – Seiten liegen auf der Marketing-Domain. */
export function LegalLinks({ className = "" }: { className?: string }) {
  return (
    <nav
      aria-label={t("legal.label")}
      className={`flex flex-wrap gap-x-4 gap-y-1 text-xs text-text-muted ${className}`}
    >
      {LEGAL_PAGES.map(([path, label]) => (
        <a key={path} href={marketingUrl(path)} className="hover:text-text">
          {t(label)}
        </a>
      ))}
    </nav>
  );
}
