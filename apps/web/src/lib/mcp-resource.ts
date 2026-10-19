import { env } from "./env";

/**
 * Die eine geschützte Ressource, für die OAuth-Apps (claude.ai-Connector) Tokens bekommen: der
 * MCP-Endpunkt der App-Domain (ADR-008). Tokens anderer Ressourcen gelten dort nicht (Audience).
 */
export const MCP_RESOURCE = new URL("/mcp", env.APP_URL).toString();

/** RFC 9728: Wo ein Client nachliest, welcher Autorisierungs-Server Tokens für /mcp ausstellt. */
export const PROTECTED_RESOURCE_METADATA_URL = new URL(
  "/.well-known/oauth-protected-resource/mcp",
  env.APP_URL,
).toString();

/** Aussteller (Better Auth unter /api/auth) */
export const OAUTH_ISSUER = new URL("/api/auth", env.APP_URL).toString().replace(/\/$/, "");
