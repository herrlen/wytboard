"use client";

import { useMemo } from "react";
import { translator, type Translate } from "./index";
import { useLocale } from "./locale-context";

export { useLocale } from "./locale-context";

/** Übersetzer für Client-Komponenten (Sprache aus dem Root-Layout). */
export function useT(): Translate {
  const locale = useLocale();
  return useMemo(() => translator(locale), [locale]);
}
