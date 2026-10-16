import { LOCALES, type Locale } from "@/i18n/config";
import { setLocaleAction } from "@/lib/locale-action";

const NAMES: Record<Locale, string> = { de: "Deutsch", en: "English" };

/**
 * Sprachumschalter DE | EN. Ein Formular mit zwei Knöpfen: funktioniert ohne JavaScript, per
 * Tastatur und in Server- wie Client-Komponenten (Server Action, keine Hooks).
 */
export function LocaleSwitch({
  locale,
  label,
  className = "",
}: {
  locale: Locale;
  /** „Sprache“ in der aktuellen Sprache */
  label: string;
  className?: string;
}) {
  return (
    <form
      action={setLocaleAction}
      aria-label={label}
      role="group"
      className={`inline-flex items-center rounded-ui border border-border text-xs font-medium ${className}`}
    >
      {LOCALES.map((l, i) => (
        <button
          key={l}
          type="submit"
          name="locale"
          value={l}
          lang={l}
          aria-pressed={l === locale}
          aria-label={NAMES[l]}
          className={`px-2 py-1 uppercase focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand ${
            i === 0 ? "rounded-l-ui" : "rounded-r-ui border-l border-border"
          } ${l === locale ? "bg-surface-muted text-text" : "text-text-muted hover:text-text"}`}
        >
          {l}
        </button>
      ))}
    </form>
  );
}
