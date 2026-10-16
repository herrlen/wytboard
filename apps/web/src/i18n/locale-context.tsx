"use client";

import { createContext, useContext, type ReactNode } from "react";
import { DEFAULT_LOCALE, type Locale } from "./config";

/*
 * Nur die Sprache, keine Wörterbücher: das Root-Layout bindet den Provider auf jeder Seite ein,
 * die Texte lädt erst `useT` (./client) in den Komponenten, die sie brauchen.
 */
const LocaleContext = createContext<Locale>(DEFAULT_LOCALE);

/** Gibt die serverseitig ermittelte Sprache an Client-Komponenten weiter (Root-Layout). */
export function LocaleProvider({ locale, children }: { locale: Locale; children: ReactNode }) {
  return <LocaleContext value={locale}>{children}</LocaleContext>;
}

export function useLocale(): Locale {
  return useContext(LocaleContext);
}
