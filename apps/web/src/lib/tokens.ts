import { createHash, randomBytes } from "node:crypto";

/** Zufälliges Token für Links (32 Byte, base64url). Gespeichert wird nur der Hash. */
export function newToken(): string {
  return randomBytes(32).toString("base64url");
}

export function hashToken(token: string): string {
  return createHash("sha256").update(token).digest("hex");
}
