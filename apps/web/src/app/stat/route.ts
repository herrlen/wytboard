import { readBody } from "@/lib/body";
import { env } from "@/lib/env";
import { forwardHit, matomoEnabled } from "@/lib/matomo";
import { clientIp } from "@/lib/matomo-params";
import { runAfterResponse } from "@/lib/after-response";
import { allow } from "@/lib/rate-limit";
import { hasOptOut, headerSignal } from "@/lib/tracking-optout";

export const dynamic = "force-dynamic";

/** Ein Tracking-Aufruf hat wenige hundert Bytes; 16 KB lassen Platz für lange Adressen und Events. */
const MAX_BODY = 16 * 1024;
/** Aufrufe je Client-Adresse und Minute – Seitenaufrufe und Events eines Tabs passen locker hinein. */
const HITS_PER_MINUTE = 120;

const HEADERS = { "Cache-Control": "no-store", "X-Robots-Tag": "noindex, nofollow" };

/**
 * Matomo-Endpunkt auf der eigenen Domain (src/lib/matomo.ts), auf wytboard.com und
 * app.wytboard.com. Antwortet sofort und reicht danach weiter.
 */
async function handle(request: Request): Promise<Response> {
  if (!matomoEnabled()) return new Response(null, { status: 404, headers: HEADERS });
  // Widerspruch (Cookie wyt_optout vom Schalter der Datenschutzerklärung), Do Not Track oder
  // Global Privacy Control: annehmen und verwerfen – auch wenn ein alter Tab noch sendet.
  if (hasOptOut(request.headers.get("cookie")) || headerSignal(request.headers)) {
    return new Response(null, { status: 204, headers: HEADERS });
  }
  // Die Adresse dient nur diesem Zähler im Arbeitsspeicher und – gekürzt – Matomo (Datenschutz §7).
  const ip = clientIp(request.headers.get("x-forwarded-for"), env.TRUSTED_PROXIES);
  if (env.RATE_LIMITS === "on" && !allow(`stat:${ip || "unknown"}`, HITS_PER_MINUTE, 60_000)) {
    return new Response(null, { status: 429, headers: HEADERS });
  }
  const params = new URL(request.url).searchParams;
  if (request.method === "POST") {
    // Gezählt gelesen: Ein zu großer (auch gechunkter) Body landet nie ganz im Speicher.
    const body = await readBody(request, MAX_BODY);
    if (!body) return new Response(null, { status: 413, headers: HEADERS });
    for (const [k, v] of new URLSearchParams(new TextDecoder().decode(body))) params.append(k, v);
  }
  const ua = request.headers.get("user-agent") ?? "";
  const lang = request.headers.get("accept-language") ?? "";
  runAfterResponse(() => forwardHit(params, ip, ua, lang), "matomo: Weiterleitung gescheitert");
  return new Response(null, { status: 204, headers: HEADERS });
}

export { handle as GET, handle as POST };
