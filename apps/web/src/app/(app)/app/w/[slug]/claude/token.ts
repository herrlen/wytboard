import { randomBytes } from "node:crypto";
import { API_TOKEN_PREFIX } from "@/mcp/authenticate";

/** Neues API-Token: Präfix plus 32 Zufallsbytes (base64url). */
export function newApiToken(): string {
  return `${API_TOKEN_PREFIX}${randomBytes(32).toString("base64url")}`;
}
