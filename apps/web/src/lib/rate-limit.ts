import { createHmac, randomBytes } from "node:crypto";

/**
 * Einfacher Zähler im Speicher (eine Web-Instanz). Reicht gegen Mail-Bombing einzelner Adressen;
 * ab mehreren Instanzen nach Redis verschieben.
 */
const hits = new Map<string, number[]>();

export function allow(key: string, max: number, windowMs: number, now = Date.now()): boolean {
  const recent = (hits.get(key) ?? []).filter((t) => now - t < windowMs);
  if (recent.length >= max) {
    hits.set(key, recent);
    return false;
  }
  recent.push(now);
  hits.set(key, recent);
  return true;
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
