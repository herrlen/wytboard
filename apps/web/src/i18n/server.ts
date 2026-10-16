import { cookies } from "next/headers";
import { cache } from "react";
import {
  DEFAULT_LOCALE,
  LOCALE_COOKIE,
  parseLocale,
  translator,
  type Locale,
  type Translate,
} from "./index";

/**
 * Sprache der laufenden Anfrage – nur aus dem Cookie, kein Accept-Language (bewusst:
 * gleiche Adresse, gleiche Sprache, bis jemand umschaltet). Einmal pro Anfrage gelesen.
 */
export const getLocale = cache(async (): Promise<Locale> => {
  const store = await cookies();
  return parseLocale(store.get(LOCALE_COOKIE)?.value);
});

/** Übersetzer für Server-Komponenten, Server Actions und Route Handler. */
export async function getT(): Promise<Translate> {
  return translator(await getLocale());
}

/**
 * Wie `getT`, aber auch außerhalb einer Anfrage nutzbar (Callbacks von Bibliotheken, Tests):
 * ohne Anfrage-Kontext gilt Deutsch.
 */
export async function getRequestT(): Promise<Translate> {
  return translator(await getRequestLocale());
}

/** Sprache der Anfrage; ohne Anfrage-Kontext Deutsch. */
export async function getRequestLocale(): Promise<Locale> {
  try {
    return await getLocale();
  } catch {
    return DEFAULT_LOCALE;
  }
}
