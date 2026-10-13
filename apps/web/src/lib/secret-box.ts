import { createCipheriv, createDecipheriv, hkdfSync, randomBytes } from "node:crypto";

const VERSION = "v1";
const IV_BYTES = 12;
const TAG_BYTES = 16;

function derive(secret: string, purpose: string): Buffer {
  return Buffer.from(hkdfSync("sha256", secret, "wytboard", purpose, 32));
}

/**
 * Geheimnis verschlüsseln (AES-256-GCM, Schlüssel per HKDF aus einem Server-Secret und einem
 * Zweck abgeleitet). Ergebnis: „v1.<base64url(iv | tag | daten)>“.
 */
export function seal(plain: string, secret: string, purpose: string): string {
  const iv = randomBytes(IV_BYTES);
  const cipher = createCipheriv("aes-256-gcm", derive(secret, purpose), iv);
  const data = Buffer.concat([cipher.update(plain, "utf8"), cipher.final()]);
  return `${VERSION}.${Buffer.concat([iv, cipher.getAuthTag(), data]).toString("base64url")}`;
}

/** Gegenstück zu `seal`; null, wenn das Format nicht passt oder der Inhalt manipuliert wurde. */
export function open(sealed: string, secret: string, purpose: string): string | null {
  const [version, body] = sealed.split(".");
  if (version !== VERSION || !body) return null;
  try {
    const raw = Buffer.from(body, "base64url");
    const decipher = createDecipheriv(
      "aes-256-gcm",
      derive(secret, purpose),
      raw.subarray(0, IV_BYTES),
    );
    decipher.setAuthTag(raw.subarray(IV_BYTES, IV_BYTES + TAG_BYTES));
    return Buffer.concat([
      decipher.update(raw.subarray(IV_BYTES + TAG_BYTES)),
      decipher.final(),
    ]).toString("utf8");
  } catch {
    return null;
  }
}
