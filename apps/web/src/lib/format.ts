import { intlLocale, type Locale } from "@/i18n/config";

const formats = new Map<Locale, Intl.DateTimeFormat>();

export function formatDate(date: Date, locale: Locale): string {
  let format = formats.get(locale);
  if (!format) {
    format = new Intl.DateTimeFormat(intlLocale(locale), { dateStyle: "medium" });
    formats.set(locale, format);
  }
  return format.format(date);
}

/** Datum mit Uhrzeit, kurz (Kommentare, Versionen). */
export function formatDateTime(iso: string, locale: Locale): string {
  return new Date(iso).toLocaleString(intlLocale(locale), {
    dateStyle: "short",
    timeStyle: "short",
  });
}
