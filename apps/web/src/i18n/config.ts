/* Sprach-Konfiguration ohne Texte – für Client-Code, der keine Wörterbücher laden soll. */

/** Sprachen der Oberfläche. Deutsch ist Vorgabe (CLAUDE.md, Regel 8). */
export const LOCALES = ["de", "en"] as const;
export type Locale = (typeof LOCALES)[number];
export const DEFAULT_LOCALE: Locale = "de";
/** Cookie mit der gewählten Sprache – gilt für wytboard.com und app.wytboard.com. */
export const LOCALE_COOKIE = "wytboard_lang";

export function isLocale(value: unknown): value is Locale {
  return typeof value === "string" && (LOCALES as readonly string[]).includes(value);
}

/** Wert eines Sprach-Cookies → Sprache; Unbekanntes fällt auf Deutsch zurück. */
export function parseLocale(value: string | null | undefined): Locale {
  return isLocale(value) ? value : DEFAULT_LOCALE;
}

/** Datumsformat zur Sprache (Intl). */
export const intlLocale = (locale: Locale): string => (locale === "en" ? "en-GB" : "de-DE");
