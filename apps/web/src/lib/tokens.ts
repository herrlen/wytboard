import { randomToken } from "@wytboard/shared/crypto";

export { hashToken } from "@wytboard/shared/crypto";

/** Zufälliges Token für Links (32 Byte, base64url). Gespeichert wird nur der Hash. */
export function newToken(): string {
  return randomToken(32);
}
