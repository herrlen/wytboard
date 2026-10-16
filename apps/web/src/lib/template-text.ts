import type { TemplateMeta } from "@wytboard/templates";
import { translateOptional, type Locale } from "@/i18n";

/**
 * Name und Beschreibung einer Vorlage in der Sprache der Oberfläche. Deutsch kommt aus
 * `@wytboard/templates`, Übersetzungen aus `messages/<locale>.json` (templateCatalog.<slug>).
 * Der Inhalt der Vorlage (Texte auf dem Board) bleibt deutsch.
 */
export function templateText(locale: Locale) {
  return <T extends TemplateMeta>(meta: T): T => ({
    ...meta,
    name: translateOptional(locale, `templateCatalog.${meta.slug}.name`) ?? meta.name,
    description:
      translateOptional(locale, `templateCatalog.${meta.slug}.description`) ?? meta.description,
  });
}
