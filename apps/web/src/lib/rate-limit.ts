import { createHmac, randomBytes } from "node:crypto";

/**
 * Einfacher Zähler im Speicher (eine Web-Instanz). Reicht gegen Mail-Bombing einzelner Adressen;
 * ab mehreren Instanzen nach Redis verschieben. Abgelaufene Schlüssel räumt ein Durchlauf höchstens
 * einmal pro Minute weg; über `MAX_KEYS` fallen die ältesten Schlüssel – die Map wächst so nicht
 * unbegrenzt (z. B. bei vielen IPs oder Adressen).
 */
const hits = new Map<string, { windowMs: number; times: number[] }>();
const SWEEP_MS = 60_000;
const MAX_KEYS = 100_000;
let lastSweep = 0;

function sweep(now: number): void {
  for (const [key, entry] of hits) {
    const last = entry.times.at(-1);
    if (last === undefined || now - last >= entry.windowMs) hits.delete(key);
  }
  // Immer noch zu viele: die ältesten Schlüssel (Einfügereihenfolge) fallen weg
  for (const key of hits.keys()) {
    if (hits.size <= MAX_KEYS) break;
    hits.delete(key);
  }
}

export function allow(key: string, max: number, windowMs: number, now = Date.now()): boolean {
  if (now - lastSweep >= SWEEP_MS || hits.size > MAX_KEYS) {
    lastSweep = now;
    sweep(now);
  }
  const recent = (hits.get(key)?.times ?? []).filter((t) => now - t < windowMs);
  if (recent.length >= max) {
    hits.set(key, { windowMs, times: recent });
    return false;
  }
  recent.push(now);
  hits.set(key, { windowMs, times: recent });
  return true;
}

/** Für Tests: Zahl der gemerkten Schlüssel */
export function rateLimitKeys(): number {
  return hits.size;
}

/**
 * HMAC-Schlüssel für Zähler je E-Mail-Adresse: das Auth-Secret, sonst ein zufälliger Schlüssel je
 * Prozess (die Zähler leben ohnehin nur in diesem Prozess). Direkt aus `process.env`, damit die
 * reinen Module ohne vollständige Env-Prüfung testbar bleiben.
 */
const ADDRESS_KEY: string | Buffer = process.env.AUTH_SECRET || randomBytes(32);

/**
 * Zählerschlüssel für eine E-Mail-Adresse: Präfix plus HMAC-SHA-256 der normalisierten Adresse.
 * Die Adresse selbst liegt nie im Speicher (Datenschutzerklärung: „pseudonymisiert (Hash der
 * Adresse)“).
 */
export function addressKey(prefix: string, email: string): string {
  const digest = createHmac("sha256", ADDRESS_KEY)
    .update(email.trim().toLowerCase())
    .digest("base64url");
  return `${prefix}:${digest}`;
}
