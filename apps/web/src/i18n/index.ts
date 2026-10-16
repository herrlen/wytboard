import de from "../../messages/de.json";
import en from "../../messages/en.json";
import { DEFAULT_LOCALE, type Locale } from "./config";

export * from "./config";

type Messages = typeof de;
type Leaves<T, P extends string = ""> = {
  [K in keyof T & string]: T[K] extends string ? `${P}${K}` : Leaves<T[K], `${P}${K}.`>;
}[keyof T & string];
export type MessageKey = Leaves<Messages>;
export type Translate = (key: MessageKey, vars?: Record<string, string | number>) => string;

/** Der Typ hält en.json vollständig: fehlt ein Schlüssel, schlägt `tsc` fehl. */
const MESSAGES: Record<Locale, Messages> = { de, en };

function lookup(messages: Messages, key: string): string | undefined {
  let node: unknown = messages;
  for (const part of key.split(".")) {
    if (node === null || typeof node !== "object") return undefined;
    node = (node as Record<string, unknown>)[part];
  }
  return typeof node === "string" ? node : undefined;
}

/** Text-Lookup für eine Sprache. Platzhalter wie {name} werden ersetzt. */
export function translate(
  locale: Locale,
  key: MessageKey,
  vars?: Record<string, string | number>,
): string {
  const text = lookup(MESSAGES[locale], key) ?? lookup(MESSAGES[DEFAULT_LOCALE], key);
  if (text === undefined) throw new Error(`Fehlender Text: ${key}`);
  if (!vars) return text;
  return text.replace(/\{(\w+)\}/g, (match, name: string) =>
    name in vars ? String(vars[name]) : match,
  );
}

/** Übersetzer für eine feste Sprache. */
export function translator(locale: Locale): Translate {
  return (key, vars) => translate(locale, key, vars);
}

/** Wie `translate`, aber für Schlüssel, die es nicht geben muss (z. B. Vorlagen-Katalog). */
export function translateOptional(locale: Locale, key: string): string | undefined {
  return lookup(MESSAGES[locale], key);
}
