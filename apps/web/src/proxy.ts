import { NextResponse, type NextRequest } from "next/server";
import { noindexHeader, resolveHost } from "./lib/host-routing";
import { contentSecurityPolicy, createNonce } from "./lib/security-headers";

const DEFAULT_APP_URL = "http://app.localhost:3000";

/**
 * Laufzeitwert lesen, ohne dass der Build ihn einsetzt: NEXT_PUBLIC_* würde sonst beim Bauen
 * fest eingetragen (im Docker-Build steht dort die Live-Adresse, in E2E-Läufen eine andere).
 */
function runtimeEnv(name: string): string | undefined {
  return process.env[name];
}

/**
 * Host-Routing: wytboard.com → Marketing, app.wytboard.com → App (Next 16: proxy statt middleware).
 * Dazu die Content-Security-Policy mit frischer Nonce je Anfrage: Next liest sie aus dem
 * Request-Header und versieht seine eigenen Skripte damit (alle Seiten rendern dynamisch).
 */
export function proxy(request: NextRequest) {
  const appUrl = process.env.APP_URL ?? DEFAULT_APP_URL;
  const decision = resolveHost(request.headers.get("host"), request.nextUrl.pathname, appUrl);

  if (decision.type === "redirect") {
    const target = new URL(decision.url);
    target.search = request.nextUrl.search;
    return NextResponse.redirect(target, 308);
  }

  const csp = contentSecurityPolicy({
    nonce: createNonce(),
    dev: process.env.NODE_ENV === "development",
    syncUrl: runtimeEnv(["NEXT_PUBLIC", "SYNC_URL"].join("_")) ?? "ws://localhost:3001",
    appUrl,
    marketingUrl: process.env.MARKETING_URL,
  });
  const headers = new Headers(request.headers);
  headers.set("content-security-policy", csp);

  let response: NextResponse;
  if (decision.type === "rewrite") {
    const url = request.nextUrl.clone();
    url.pathname = decision.pathname;
    response = NextResponse.rewrite(url, { request: { headers } });
  } else {
    response = NextResponse.next({ request: { headers } });
  }
  response.headers.set("Content-Security-Policy", csp);
  // App-Domain und API nie in Suchmaschinen (auch Share-Links /s/…)
  if (noindexHeader(request.headers.get("host"), request.nextUrl.pathname, appUrl)) {
    response.headers.set("X-Robots-Tag", "noindex, nofollow");
  }
  return response;
}

// /stat und /stat.js (Matomo-Proxy) laufen am Proxy vorbei: kein Puffern des Bodys, keine CSP
// nötig, auf beiden Hosts gleich. Die Route setzt X-Robots-Tag selbst.
export const config = {
  matcher: [
    "/((?!_next/static|_next/image|favicon.ico|stat$|stat\\.js$|.*\\.(?:svg|png|jpg|jpeg|webp|ico|txt|xml)$).*)",
  ],
};
