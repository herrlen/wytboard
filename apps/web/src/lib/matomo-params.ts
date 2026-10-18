import { BlockList, isIP } from "node:net";

// Reine Hilfen für den Matomo-Proxy (src/app/stat/route.ts) – ohne Env und server-only, damit testbar.

/**
 * Parameter der Matomo-Tracking-API, die der Browser schicken darf (Allowlist). Alles andere fällt
 * weg – vor allem, was nur eine authentifizierte Anfrage setzen darf (token_auth, cip, cdt,
 * country/region/city/lat/long, ua, uid, cid, idsite, rec, new_visit, lang) und die Besucher- bzw.
 * Cookie-Werte des Trackers (_id, _idn …): Ohne sie bildet Matomo den Besuch aus einem
 * serverseitigen Hash, der täglich wechselt.
 */
const ALLOWED = new Set([
  // Seitenaufruf und Grunddaten
  "action_name",
  "url",
  "urlref",
  "rand",
  "apiv",
  "h",
  "m",
  "s",
  "res",
  "cookie",
  "pv_id",
  "ca",
  "send_image",
  "ping",
  // Ladezeiten
  "pf_net",
  "pf_srv",
  "pf_tfr",
  "pf_dm1",
  "pf_dm2",
  "pf_onl",
  "gt_ms",
  // Browser-Merkmale (Client Hints, alte Plugin-Flags)
  "uadata",
  "pdf",
  "qt",
  "realp",
  "wma",
  "fla",
  "java",
  "ag",
  // Events
  "e_c",
  "e_a",
  "e_n",
  "e_v",
]);
const MAX_PARAMS = 60;
const MAX_VALUE = 2048;

/** Behält nur erlaubte Tracking-Parameter aus dem Browser (begrenzt in Anzahl und Länge). */
export function trackingParams(input: URLSearchParams): URLSearchParams {
  const out = new URLSearchParams();
  for (const [key, value] of input) {
    if (out.size >= MAX_PARAMS) break;
    if (!ALLOWED.has(key) || value.length > MAX_VALUE) continue;
    out.append(key, value);
  }
  return out;
}

/**
 * Kürzt die Client-Adresse, bevor sie unseren Server verlässt: IPv4 auf zwei Bytes, IPv6 auf die
 * ersten 48 Bit. Das Land lässt sich noch bestimmen, die Person nicht mehr.
 */
export function anonymizeIp(raw: string): string {
  let ip = raw.trim();
  if (ip.startsWith("::ffff:") && isIP(ip.slice(7)) === 4) ip = ip.slice(7);
  const version = isIP(ip);
  if (version === 4) {
    const [a, b] = ip.split(".");
    return `${a}.${b}.0.0`;
  }
  if (version === 6) {
    const [head = "", tail] = ip.split("::");
    const left = head ? head.split(":") : [];
    const right = tail ? tail.split(":") : [];
    const groups =
      tail === undefined
        ? left
        : [...left, ...Array<string>(8 - left.length - right.length).fill("0"), ...right];
    return `${groups
      .slice(0, 3)
      .map((g) => g || "0")
      .join(":")}::`;
  }
  return "";
}

function blockList(trusted: readonly string[]): BlockList {
  const list = new BlockList();
  for (const entry of trusted) {
    const [address = "", prefix] = entry.split("/");
    const type = isIP(address) === 6 ? "ipv6" : "ipv4";
    if (!isIP(address)) continue;
    if (prefix === undefined) list.addAddress(address, type);
    else list.addSubnet(address, Number(prefix), type);
  }
  return list;
}

/**
 * Client-Adresse aus X-Forwarded-For wie bei der Anmeldung (TRUSTED_PROXIES, packages/shared
 * env.ts): von rechts lesen und bekannte Proxys überspringen. Was der Client selbst links davor
 * mitschickt, zählt nicht. Leer, wenn keine brauchbare Adresse dasteht.
 */
export function clientIp(forwardedFor: string | null, trusted: readonly string[]): string {
  if (!forwardedFor) return "";
  const list = blockList(trusted);
  const hops = forwardedFor
    .split(",")
    .map((h) => h.trim())
    .filter(Boolean);
  for (let i = hops.length - 1; i >= 0; i--) {
    let hop = hops[i]!;
    if (hop.startsWith("::ffff:") && isIP(hop.slice(7)) === 4) hop = hop.slice(7);
    const version = isIP(hop);
    if (!version) return "";
    if (!list.check(hop, version === 6 ? "ipv6" : "ipv4")) return hop;
  }
  return "";
}
