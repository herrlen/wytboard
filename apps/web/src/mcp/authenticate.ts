import { authenticateApiToken, authenticateOAuthAccessToken, type McpActor } from "@wytboard/db";
import { db } from "@/lib/db";
import { MCP_RESOURCE } from "@/lib/mcp-resource";
import { hashToken } from "@/lib/tokens";

/** Präfix der Workspace-API-Tokens (ADR-008) – leicht zu erkennen, z. B. für Secret-Scanner */
export const API_TOKEN_PREFIX = "wyt_";

/** Bearer-Token aus dem Authorization-Header (nur dort, nie aus der URL). */
export function bearerToken(header: string | null): string | null {
  const match = /^Bearer\s+([A-Za-z0-9._~+/=-]{16,512})$/i.exec(header ?? "");
  return match?.[1] ?? null;
}

/**
 * Token → handelnde Person samt Workspace. `wyt_…` sind API-Tokens, alles andere wird als
 * OAuth-Access-Token für MCP_RESOURCE geprüft. Beides nur als SHA-256-Hash in der Datenbank.
 */
export async function authenticateMcp(request: Request): Promise<McpActor | null> {
  const raw = bearerToken(request.headers.get("authorization"));
  if (!raw) return null;
  const hash = hashToken(raw);
  return raw.startsWith(API_TOKEN_PREFIX)
    ? authenticateApiToken(db, hash)
    : authenticateOAuthAccessToken(db, hash, MCP_RESOURCE);
}
