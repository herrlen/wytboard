/** Pfade, die auf jedem Host gleich bleiben (/stat, /stat.js: Matomo-Proxy, ADR-006). */
const SHARED_PREFIXES = ["/health", "/api", "/_next", "/favicon.ico", "/stat", "/stat.js"];
/** Interner Pfad, unter dem die App-Routen liegen. */
export const APP_PREFIX = "/app";

export type HostDecision =
  { type: "next" } | { type: "rewrite"; pathname: string } | { type: "redirect"; url: string };

function stripPort(host: string): string {
  return host.replace(/:\d+$/, "").toLowerCase();
}

/** Gehört der Host zur App-Domain (Port egal)? */
export function isAppHost(host: string | null, appUrl: string): boolean {
  return host !== null && stripPort(host) === new URL(appUrl).hostname.toLowerCase();
}

/**
 * Suchmaschinen-Sperre per Header (X-Robots-Tag): die ganze App-Domain – Seiten, Share-Links, API –
 * und die API auf jedem Host. Die App-Domain sperrt robots.txt bewusst nicht, sonst sähe Google
 * diesen Header nie (lib/seo.ts).
 */
export function noindexHeader(host: string | null, pathname: string, appUrl: string): boolean {
  return isAppHost(host, appUrl) || pathname === "/api" || pathname.startsWith("/api/");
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
  const isAppPath = pathname === APP_PREFIX || pathname.startsWith(`${APP_PREFIX}/`);

  if (isAppHost(host, appUrl)) {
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
