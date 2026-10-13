import { env } from "./env";
import { open, seal } from "./secret-box";

/*
 * Anthropic-Schlüssel der Workspaces: verschlüsselt in der Datenbank, Schlüssel dafür aus
 * AUTH_SECRET abgeleitet. Wird AUTH_SECRET gewechselt, müssen die Workspaces ihren Schlüssel neu
 * eintragen (DEPLOYMENT.md §9). Klartext nur im Speicher, nie in Logs oder Antworten.
 */
const PURPOSE = "ai-api-key";

export const encryptAiKey = (key: string): string => seal(key, env.AUTH_SECRET, PURPOSE);
export const decryptAiKey = (stored: string): string | null =>
  open(stored, env.AUTH_SECRET, PURPOSE);
/** Letzte vier Zeichen zur Anzeige („…wxyz“). */
export const aiKeyHint = (key: string): string => key.slice(-4);
