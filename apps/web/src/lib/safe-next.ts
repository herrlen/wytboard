/** Nur relative Pfade innerhalb der App als Rücksprungziel – verhindert offene Weiterleitungen. */
export function safeNext(next: string | null | undefined): string {
  if (!next || !next.startsWith("/") || next.startsWith("//") || next.startsWith("/\\")) return "/";
  return next;
}

/** Seite „Passwort festlegen“ mit Rücksprungziel. */
export function setPasswordPath(next?: string): string {
  const target = safeNext(next);
  return target === "/"
    ? "/passwort-festlegen"
    : `/passwort-festlegen?next=${encodeURIComponent(target)}`;
}
