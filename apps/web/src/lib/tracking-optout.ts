/*
 * Widerspruch gegen die Reichweitenmessung (ADR-006, Datenschutz Abschnitt 7): ein technisch
 * notwendiges Cookie `wyt_optout=1` (§ 25 Abs. 2 Nr. 2 TDDDG – es speichert nur den Widerspruch).
 * Es gilt für wytboard.com und app.wytboard.com (gleiche Domain wie das Sprach-Cookie) und ist
 * bewusst für Skripte lesbar: Der Tracker prüft es vor dem Start und vor jedem Aufruf, /stat
 * verwirft Aufrufe, die es mitschicken. Do Not Track und Global Privacy Control gelten genauso.
 *
 * Ohne Env, Zod oder Server-Code – wird im Browser und auf dem Server benutzt.
 */

export const OPTOUT_COOKIE = "wyt_optout";
/** 400 Tage – länger lässt Chrome kein Cookie leben (Obergrenze seit 2022). */
export const OPTOUT_MAX_AGE = 400 * 24 * 60 * 60;

/** Steht `wyt_optout=1` im Cookie-Header bzw. in `document.cookie`? */
export function hasOptOut(cookieHeader: string | null | undefined): boolean {
  if (!cookieHeader) return false;
  return cookieHeader.split(";").some((part) => part.trim() === `${OPTOUT_COOKIE}=1`);
}

/** Do Not Track oder Global Privacy Control aus den Anfrage-Headern. */
export function headerSignal(headers: { get(name: string): string | null }): boolean {
  return headers.get("dnt") === "1" || headers.get("sec-gpc") === "1";
}

interface PrivacyNavigator {
  doNotTrack?: string | null;
  globalPrivacyControl?: boolean;
}

/** Do Not Track oder Global Privacy Control im Browser. */
export function browserSignal(nav: PrivacyNavigator | undefined, win?: { doNotTrack?: string }) {
  if (!nav) return false;
  const dnt = nav.doNotTrack ?? win?.doNotTrack;
  return dnt === "1" || dnt === "yes" || nav.globalPrivacyControl === true;
}

/** Cookie-Zeile zum Setzen (`on`) oder Löschen des Widerspruchs. */
export function optOutCookie(on: boolean, options: { domain?: string; secure: boolean }): string {
  return [
    `${OPTOUT_COOKIE}=${on ? "1" : ""}`,
    "Path=/",
    `Max-Age=${on ? OPTOUT_MAX_AGE : 0}`,
    "SameSite=Lax",
    ...(options.domain ? [`Domain=${options.domain}`] : []),
    ...(options.secure ? ["Secure"] : []),
  ].join("; ");
}

/** Im Browser: Widerspruch gesetzt oder ein Browser-Signal aktiv – dann wird nichts gemessen. */
export function measurementBlocked(): boolean {
  if (typeof document === "undefined") return true;
  const nav = typeof navigator === "undefined" ? undefined : (navigator as PrivacyNavigator);
  return hasOptOut(document.cookie) || browserSignal(nav, window as { doNotTrack?: string });
}
