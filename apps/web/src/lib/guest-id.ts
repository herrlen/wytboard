import { createHmac, randomInt, timingSafeEqual } from "node:crypto";

/**
 * Gast-Kennung (Share-Link-Gäste ohne Konto): Der Server vergibt sie und signiert sie im Cookie
 * `wyt_guest` – vorher wählte der Browser sie selbst, damit ließen sich Kommentar-Limit und
 * Voting („eine Stimme je Person“) mit beliebig vielen Kennungen umgehen. Ohne Cookie bekommt der
 * Gast beim Öffnen des Links eine neue Kennung.
 */
export const GUEST_COOKIE = "wyt_guest";
/** 30 Tage: Kommentare bleiben so lange als „eigene“ erkennbar */
export const GUEST_COOKIE_MAX_AGE = 30 * 24 * 60 * 60;
const ID = /^[a-z0-9]{16}$/;

function signature(id: string, secret: string): Buffer {
  return createHmac("sha256", secret).update(`guest-id:${id}`).digest();
}

export function newGuestId(): string {
  // 16 Zeichen aus a-z0-9 (Format wie bisher, passt zu `guest:<id>` im Ticket), gleichverteilt
  // über randomInt statt Byte % 36 (das bevorzugte die ersten Zeichen leicht), rund 82 Bit
  return Array.from({ length: 16 }, () => randomInt(36).toString(36)).join("");
}

/** Cookie-Wert `<id>.<signatur>` */
export function signGuestId(id: string, secret: string): string {
  return `${id}.${signature(id, secret).toString("base64url")}`;
}

/** Kennung aus dem Cookie-Wert, wenn die Signatur stimmt – sonst null. */
export function verifyGuestId(value: string | null | undefined, secret: string): string | null {
  if (!value || value.length > 100) return null;
  const [id, sig, extra] = value.split(".");
  if (!id || !sig || extra !== undefined || !ID.test(id)) return null;
  const expected = signature(id, secret);
  const given = Buffer.from(sig, "base64url");
  if (given.length !== expected.length || !timingSafeEqual(given, expected)) return null;
  return id;
}
