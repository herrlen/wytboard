import { env } from "@/lib/env";
import { anonymizeIp, trackingParams } from "@/lib/matomo-params";

/*
 * Eigenes Matomo (analytics.klatxt.de, gleicher Betreiber, bei mittwald) hinter der eigenen Domain
 * (ADR-006): Der Browser spricht nur mit /stat und /stat.js, die Web-App reicht serverseitig
 * weiter. /stat.js ist der Tracker, eingecheckt in public/stat.js (offizielles Release, siehe
 * docs/DEPLOYMENT.md) – zur Laufzeit kommt kein Code vom Matomo-Server. Ohne Cookies; die IP kürzen
 * wir hier, bevor sie Matomo erreicht, damit die Zusage der Datenschutzerklärung nicht an einer
 * Matomo-Einstellung hängt. Ohne MATOMO_URL, MATOMO_SITE_ID und MATOMO_TOKEN ist alles aus (kein
 * Tracker, /stat antwortet 404).
 */

const TIMEOUT_MS = 4_000;
let lastFailureLog = 0;

export function matomoEnabled(): boolean {
  return Boolean(env.MATOMO_URL && env.MATOMO_SITE_ID && env.MATOMO_TOKEN);
}

/** Site-ID für den Browser, nur wenn Matomo eingeschaltet ist. */
export function matomoSiteId(): string | null {
  return matomoEnabled() ? (env.MATOMO_SITE_ID ?? null) : null;
}

/** Reicht einen Tracking-Aufruf weiter. Wirft nie – ein verlorener Aufruf darf nichts stören. */
export async function forwardHit(
  params: URLSearchParams,
  ip: string,
  userAgent: string,
  language: string,
): Promise<void> {
  if (!matomoEnabled()) return;
  const data = trackingParams(params);
  if (data.size === 0) return;
  data.set("idsite", env.MATOMO_SITE_ID ?? "");
  data.set("rec", "1");
  const cip = anonymizeIp(ip);
  if (cip) data.set("cip", cip);
  data.set("token_auth", env.MATOMO_TOKEN ?? "");
  try {
    await fetch(`${env.MATOMO_URL!.replace(/\/+$/, "")}/matomo.php`, {
      method: "POST",
      body: data,
      headers: {
        "User-Agent": userAgent.slice(0, 512) || "wytboard-proxy",
        "Accept-Language": language.slice(0, 256),
      },
      signal: AbortSignal.timeout(TIMEOUT_MS),
      cache: "no-store",
    });
  } catch (e) {
    // Nur die Art des Fehlers, nie Parameter oder Adressen (CLAUDE.md, Regel 5); höchstens einmal
    // je Minute, damit ein nicht erreichbares Matomo das Log nicht flutet
    const now = Date.now();
    if (now - lastFailureLog >= 60_000) {
      lastFailureLog = now;
      console.error("matomo: Aufruf nicht zugestellt", e instanceof Error ? e.name : "unknown");
    }
  }
}
