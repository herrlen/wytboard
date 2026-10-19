import { findOAuthClient } from "@wytboard/db";
import {
  oauthProviderAuthServerMetadata,
  oauthProviderOpenIdConfigMetadata,
  verifyOAuthQueryParams,
} from "@better-auth/oauth-provider";
import { auth } from "./auth";
import { db } from "./db";
import { env } from "./env";
import { MCP_RESOURCE, OAUTH_ISSUER } from "./mcp-resource";
import {
  consentRedirectUri,
  redirectTrust,
  sanitizeClientName,
  type RedirectTrust,
} from "./oauth-client-trust";

/*
 * OAuth für claude.ai-Connectoren (ADR-008): Metadaten, Fortsetzen nach der Anmeldung und die
 * Angaben der Zustimmungsseite. Der Provider selbst ist Better Auths oauth-provider (auth.ts).
 */

const cors = { "Access-Control-Allow-Origin": "*" };

/** RFC 8414 / OpenID-Discovery – unter /.well-known an der Wurzel und mit Pfad /api/auth */
export const authServerMetadata = oauthProviderAuthServerMetadata(auth, { headers: cors });
export const openIdConfig = oauthProviderOpenIdConfigMetadata(auth, { headers: cors });

/** RFC 9728: Welcher Autorisierungs-Server stellt Tokens für /mcp aus? */
export function protectedResourceMetadata(): Response {
  return Response.json(
    {
      resource: MCP_RESOURCE,
      authorization_servers: [OAUTH_ISSUER],
      bearer_methods_supported: ["header"],
      scopes_supported: ["openid", "profile", "email", "offline_access"],
      resource_name: "wytboard",
      resource_documentation: `${env.MARKETING_URL.replace(/\/$/, "")}/`,
    },
    { headers: { ...cors, "Cache-Control": "public, max-age=3600" } },
  );
}

/** Signaturfelder, die Better Auth an die Anmeldeseite hängt */
const SIGNATURE_PARAMS = ["sig", "exp", "ba_iat", "ba_pl", "ba_param"];

function toQuery(params: Record<string, string | string[] | undefined>): URLSearchParams {
  const query = new URLSearchParams();
  for (const [key, value] of Object.entries(params)) {
    if (value === undefined) continue;
    for (const v of Array.isArray(value) ? value : [value]) query.append(key, v);
  }
  return query;
}

/**
 * Der Provider schickt Abgemeldete mit einer signierten Kopie der Anfrage zur Anmeldeseite. Die
 * Anmeldung endet aber oft in einer anderen Anfrage (Anmeldelink, Registrierung, Google) – deshalb
 * geht es danach wieder zum Authorize-Endpunkt. Null, wenn es keine gültige OAuth-Anfrage ist.
 */
export async function oauthResumePath(
  params: Record<string, string | string[] | undefined>,
): Promise<string | null> {
  if (typeof params.sig !== "string" || typeof params.client_id !== "string") return null;
  const query = toQuery(params);
  const { secret } = await auth.$context;
  if (!(await verifyOAuthQueryParams(query.toString(), secret))) return null;
  for (const p of [...SIGNATURE_PARAMS, "next", "error"]) query.delete(p);
  return `/api/auth/oauth2/authorize?${query.toString()}`;
}

export interface ConsentClient {
  name: string | null;
  trust: RedirectTrust;
}

/**
 * App einer (signaturgeprüften) Anfrage: Name und wohin der Code geht. Null bei unbekannter oder
 * deaktivierter App oder einer nicht registrierten Weiterleitung. Seite und Aktion nutzen
 * dieselbe Antwort – der Server erzwingt, was die Seite gezeigt hat.
 */
export async function consentClient(query: URLSearchParams): Promise<ConsentClient | null> {
  const client = await findOAuthClient(db, query.get("client_id") ?? "");
  if (!client) return null;
  const trust = redirectTrust(consentRedirectUri(query.get("redirect_uri"), client.redirectUris));
  if (!trust) return null;
  return { name: sanitizeClientName(client.name) ?? null, trust };
}

/** Signierte Anfrage der Zustimmungsseite prüfen. */
export async function verifiedConsentQuery(raw: string): Promise<URLSearchParams | null> {
  if (!raw || raw.length > 8000) return null;
  const { secret } = await auth.$context;
  return (await verifyOAuthQueryParams(raw, secret)) ? new URLSearchParams(raw) : null;
}

export { toQuery };
