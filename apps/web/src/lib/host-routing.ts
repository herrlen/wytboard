/** Pfade, die auf jedem Host gleich bleiben – Rechtstexte müssen auch in der App erreichbar sein. */
const SHARED_PREFIXES = ["/health", "/api", "/_next", "/favicon.ico", "/impressum", "/datenschutz"];
/** Interner Pfad, unter dem die App-Routen liegen. */
export const APP_PREFIX = "/app";

export type HostDecision =
  { type: "next" } | { type: "rewrite"; pathname: string } | { type: "redirect"; url: string };

function stripPort(host: string): string {
  return host.replace(/:\d+$/, "").toLowerCase();
}

/**
 * Entscheidet anhand des Hosts, ob eine Anfrage zur App oder zur Marketing-Site gehört.
 * app.wytboard.com/x → intern /app/x; wytboard.com/app/x → Weiterleitung auf die App-Domain.
 */
export function resolveHost(host: string | null, pathname: string, appUrl: string): HostDecision {
  if (SHARED_PREFIXES.some((prefix) => pathname === prefix || pathname.startsWith(`${prefix}/`))) {
    return { type: "next" };
  }

  const app = new URL(appUrl);
  const isAppHost = host !== null && stripPort(host) === app.hostname.toLowerCase();
  const isAppPath = pathname === APP_PREFIX || pathname.startsWith(`${APP_PREFIX}/`);

  if (isAppHost) {
    if (isAppPath) return { type: "next" };
    return {
      type: "rewrite",
      pathname: pathname === "/" ? APP_PREFIX : `${APP_PREFIX}${pathname}`,
    };
  }

  if (isAppPath) {
    const target = new URL(pathname.slice(APP_PREFIX.length) || "/", app);
    return { type: "redirect", url: target.toString() };
  }

  return { type: "next" };
}
