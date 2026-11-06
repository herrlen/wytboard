import { isLegacySealed, openLegacy } from "@wytboard/shared/crypto";
import { fieldCrypto } from "./crypto";
import { env } from "./env";

/*
 * Anthropic-Schlüssel der Workspaces: verschlüsselt in der Datenbank (AES-256-GCM, Format
 * `v1:<keyId>:…`, gebunden an den Workspace). Keys aus `ENCRYPTION_KEYS` (SECURITY.md, Rotation).
 * Klartext nur im Speicher, nie in Logs oder Antworten.
 */
const context = (workspaceId: string) => `workspace.ai_key:${workspaceId}`;
/** Zweck im Altformat (bis November 2026, Key aus AUTH_SECRET) – nur noch zum Lesen */
export const LEGACY_AI_KEY_PURPOSE = "ai-api-key";

export const encryptAiKey = (key: string, workspaceId: string): string =>
  fieldCrypto().encrypt(key, context(workspaceId));

/** null, wenn der Wert nicht zu diesem Workspace gehört, manipuliert ist oder der Key fehlt. */
export function decryptAiKey(stored: string, workspaceId: string): string | null {
  if (isLegacySealed(stored)) return openLegacy(stored, env.AUTH_SECRET, LEGACY_AI_KEY_PURPOSE);
  try {
    return fieldCrypto().decrypt(stored, context(workspaceId));
  } catch {
    return null;
  }
}

/** Letzte vier Zeichen zur Anzeige („…wxyz“). */
export const aiKeyHint = (key: string): string => key.slice(-4);
