/** Feste Basis nur zum Parsen – jedes Ziel mit anderem Ursprung ist damit fremd. */
const BASE = new URL("https://app.invalid");

/**
 * Nur relative Pfade innerhalb der App als Rücksprungziel – verhindert offene Weiterleitungen.
 * Browser entfernen Tab, Zeilenumbruch und Wagenrücklauf aus URLs und lesen „\“ wie „/“: Aus
 * „/\t/evil.example“ würde so „//evil.example“. Deshalb sind Steuerzeichen, Backslashes (auch
 * prozentkodiert) und alles, was nach dem Parsen einen anderen Ursprung hat, verboten.
 * Rückgabe ist immer der normalisierte Pfad samt Query und Fragment.
 */
export function safeNext(next: string | null | undefined): string {
  if (!next || next.length > 2048 || !next.startsWith("/")) return "/";
  if (/[\u0000-\u001f\u007f\\]/.test(next) || /%(?:5c|0[0-9a-f]|1[0-9a-f]|7f)/i.test(next)) {
    return "/";
  }
  let url: URL;
  try {
    url = new URL(next, BASE);
  } catch {
    return "/";
  }
  if (url.origin !== BASE.origin) return "/";
  const target = `${url.pathname}${url.search}${url.hash}`;
  // Doppelter Schrägstrich am Anfang wäre wieder protokoll-relativ
  return target.startsWith("//") ? "/" : target;
}

/** Seite „Passwort festlegen“ mit Rücksprungziel. */
export function setPasswordPath(next?: string): string {
  const target = safeNext(next);
  return target === "/"
    ? "/passwort-festlegen"
    : `/passwort-festlegen?next=${encodeURIComponent(target)}`;
}
