import {
  aiKeyContext,
  isLegacySealed,
  LEGACY_AI_KEY_PURPOSE,
  openLegacy,
} from "@wytboard/shared/crypto";
import { fieldCrypto } from "./crypto";
import { env } from "./env";

export { LEGACY_AI_KEY_PURPOSE } from "@wytboard/shared/crypto";

/*
 * Anthropic-Schlüssel der Workspaces: verschlüsselt in der Datenbank (AES-256-GCM, Format
 * `v1:<keyId>:…`, gebunden an den Workspace). Keys aus `ENCRYPTION_KEYS` (SECURITY.md, Rotation).
 * Klartext nur im Speicher, nie in Logs oder Antworten.
 */
export const encryptAiKey = (key: string, workspaceId: string): string =>
  fieldCrypto().encrypt(key, aiKeyContext(workspaceId));

/** null, wenn der Wert nicht zu diesem Workspace gehört, manipuliert ist oder der Key fehlt. */
export function decryptAiKey(stored: string, workspaceId: string): string | null {
  if (isLegacySealed(stored)) return openLegacy(stored, env.AUTH_SECRET, LEGACY_AI_KEY_PURPOSE);
  try {
    return fieldCrypto().decrypt(stored, aiKeyContext(workspaceId));
  } catch {
    return null;
  }
}

/** Letzte vier Zeichen zur Anzeige („…wxyz“). */
export const aiKeyHint = (key: string): string => key.slice(-4);
