/**
 * Domain-Attribut für das Sprach-Cookie, damit wytboard.com und app.wytboard.com dieselbe Wahl
 * sehen: die gemeinsame Eltern-Domain beider Adressen. `undefined` (Host-Cookie), wenn es keine
 * gibt oder eine Seite localhost bzw. eine IP ist – dort lassen Browser kein Domain-Attribut zu.
 */
export function localeCookieDomain(appUrl: string, marketingUrl: string): string | undefined {
  const app = new URL(appUrl).hostname.toLowerCase();
  const marketing = new URL(marketingUrl).hostname.toLowerCase();
  const local = (host: string) =>
    host === "localhost" ||
    host.endsWith(".localhost") ||
    /^[\d.]+$/.test(host) ||
    host.includes(":");
  if (local(app) || local(marketing)) return undefined;

  const a = app.split(".").reverse();
  const m = marketing.split(".").reverse();
  const common: string[] = [];
  for (let i = 0; i < Math.min(a.length, m.length) && a[i] === m[i]; i++) common.push(a[i]!);
  // Mindestens Name + Endung (wytboard.com), nie nur „com“
  if (common.length < 2) return undefined;
  return common.reverse().join(".");
}

/** Ein Jahr – die Wahl soll Besuche überdauern. */
export const LOCALE_COOKIE_MAX_AGE = 60 * 60 * 24 * 365;
