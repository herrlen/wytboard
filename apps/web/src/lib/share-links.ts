import { createHmac, timingSafeEqual } from "node:crypto";
import { env } from "./env";

/**
 * Share-Token = Link-ID + HMAC(AUTH_SECRET). So lässt sich der Link im Teilen-Dialog jederzeit
 * wieder anzeigen, ohne das Token im Klartext zu speichern; die Datenbank enthält nur den Hash.
 * Wer die Datenbank, aber nicht das Secret hat, kann keine gültigen Links bilden.
 */
function mac(linkId: string): string {
  return createHmac("sha256", env.AUTH_SECRET).update(`share-link:${linkId}`).digest("base64url");
}

export function shareToken(linkId: string): string {
  return `${linkId}.${mac(linkId)}`;
}

/** Prüft die Form vor jedem Datenbankzugriff (billige Abwehr von Raterei). */
export function isWellFormedShareToken(token: string): boolean {
  const [id, sig] = token.split(".");
  if (!id || !sig || token.split(".").length !== 2) return false;
  const expected = Buffer.from(mac(id));
  const given = Buffer.from(sig);
  return expected.length === given.length && timingSafeEqual(expected, given);
}

export function shareUrl(linkId: string): string {
  return `${env.APP_URL}/s/${shareToken(linkId)}`;
}
