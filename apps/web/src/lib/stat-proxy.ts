import { isIP } from "node:net";

/**
 * Statistik-Proxy (Sprint 7b): wytboard.com/stat/… → Matomo. Der Browser spricht nur mit
 * wytboard.com; Matomo sieht nie die volle IP, keine Cookies und keinen Referrer-Header.
 */

/** Öffentliche Dateinamen unter /stat → Pfade bei Matomo. Alles andere ist 404. */
export const STAT_FILES = { "m.js": "matomo.js", "m.php": "matomo.php" } as const;
export type StatFile = keyof typeof STAT_FILES;

export function isStatFile(name: string): name is StatFile {
  return Object.hasOwn(STAT_FILES, name);
}

/** Matomo-Ziel für eine erlaubte Datei, Query wird unverändert übernommen. */
export function upstreamUrl(matomoUrl: string, file: StatFile, search: string): string {
  const base = matomoUrl.endsWith("/") ? matomoUrl : `${matomoUrl}/`;
  const target = new URL(STAT_FILES[file], base);
  target.search = search;
  return target.toString();
}

/**
 * Kürzt eine IP-Adresse, bevor sie den Container verlässt: IPv4 die letzten 2 Bytes,
 * IPv6 alles nach den ersten 48 Bit. Ungültiges → null (dann wird keine IP weitergegeben).
 */
export function truncateIp(raw: string): string | null {
  const ip = raw.trim();
  const mapped = /^::ffff:(\d+\.\d+\.\d+\.\d+)$/i.exec(ip);
  if (mapped?.[1]) return truncateIp(mapped[1]);

  const version = isIP(ip);
  if (version === 4) {
    const [a, b] = ip.split(".");
    return `${a}.${b}.0.0`;
  }
  if (version === 6) {
    const groups = expandIpv6(ip);
    return groups ? `${groups.slice(0, 3).join(":")}::` : null;
  }
  return null;
}

function expandIpv6(ip: string): string[] | null {
  const withoutZone = ip.split("%")[0] ?? "";
  if (withoutZone.includes(".")) return null; // eingebettetes IPv4 außer ::ffff: – selten, nicht weitergeben
  const [head = "", tail] = withoutZone.split("::");
  const left = head ? head.split(":") : [];
  const right = tail ? tail.split(":") : [];
  const missing = 8 - left.length - right.length;
  if (tail === undefined && missing !== 0) return null;
  const groups = [...left, ...Array<string>(Math.max(missing, 0)).fill("0"), ...right];
  return groups.length === 8 ? groups.map((g) => g.toLowerCase().replace(/^0+(?=.)/, "")) : null;
}

/**
 * Erste Adresse aus X-Forwarded-For (vom Ingress gesetzt) bzw. X-Real-IP, gekürzt.
 */
export function clientIpFromHeaders(headers: Headers): string | null {
  const forwarded = headers.get("x-forwarded-for")?.split(",")[0];
  const raw = forwarded ?? headers.get("x-real-ip");
  return raw ? truncateIp(raw) : null;
}

/** Header für den Aufruf bei Matomo: nur das Nötigste, nie Cookies oder Referrer. */
export function upstreamHeaders(incoming: Headers): Headers {
  const out = new Headers();
  for (const name of ["user-agent", "accept-language", "content-type"]) {
    const value = incoming.get(name);
    if (value) out.set(name, value);
  }
  const ip = clientIpFromHeaders(incoming);
  if (ip) out.set("x-forwarded-for", ip);
  return out;
}
