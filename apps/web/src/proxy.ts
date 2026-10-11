import { NextResponse, type NextRequest } from "next/server";
import { resolveHost } from "./lib/host-routing";

const DEFAULT_APP_URL = "http://app.localhost:3000";

/** Host-Routing: wytboard.com → Marketing, app.wytboard.com → App (Next 16: proxy statt middleware). */
export function proxy(request: NextRequest) {
  const appUrl = process.env.APP_URL ?? DEFAULT_APP_URL;
  const decision = resolveHost(request.headers.get("host"), request.nextUrl.pathname, appUrl);

  if (decision.type === "rewrite") {
    const url = request.nextUrl.clone();
    url.pathname = decision.pathname;
    return NextResponse.rewrite(url);
  }
  if (decision.type === "redirect") {
    const target = new URL(decision.url);
    target.search = request.nextUrl.search;
    return NextResponse.redirect(target, 308);
  }
  return NextResponse.next();
}

export const config = {
  matcher: [
    "/((?!_next/static|_next/image|favicon.ico|.*\\.(?:svg|png|jpg|jpeg|webp|ico|txt|xml)$).*)",
  ],
};
