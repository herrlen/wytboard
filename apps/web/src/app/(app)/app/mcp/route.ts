import { WebStandardStreamableHTTPServerTransport } from "@modelcontextprotocol/sdk/server/webStandardStreamableHttp.js";
import { TECH_LIMITS, limitsFor } from "@wytboard/shared";
import { readJson, TOO_LARGE } from "@/lib/body";
import { PROTECTED_RESOURCE_METADATA_URL } from "@/lib/mcp-resource";
import { allow } from "@/lib/rate-limit";
import { authenticateMcp } from "@/mcp/authenticate";
import { createDeps } from "@/mcp/deps";
import { createMcpServer } from "@/mcp/server";

/*
 * MCP-Endpunkt app.wytboard.com/mcp (ADR-008): Streamable HTTP, zustandslos, JSON-Antworten.
 * Zugang: Workspace-API-Token (wyt_…) oder OAuth-Access-Token eines Connectors (claude.ai), beide
 * als Bearer. Jede Anfrage bekommt einen eigenen Server für die Person und den Workspace des
 * Tokens; Rechte werden bei jeder Anfrage neu aus der Datenbank gelesen.
 */

export const dynamic = "force-dynamic";

const json = (status: number, body: unknown, headers: Record<string, string> = {}) =>
  Response.json(body, { status, headers: { "Cache-Control": "no-store", ...headers } });

/** 401 mit Verweis nach RFC 9728 – so finden OAuth-Clients den Weg zur Anmeldung. */
function unauthorized(): Response {
  return json(
    401,
    { error: { code: "unauthorized", message: "Valid wytboard API token or sign-in required." } },
    {
      "WWW-Authenticate": `Bearer realm="wytboard", resource_metadata="${PROTECTED_RESOURCE_METADATA_URL}"`,
    },
  );
}

/** Budget verbrauchen: eine Einheit je JSON-RPC-Nachricht, damit ein Batch nicht vervielfacht. */
function spend(key: string, max: number, cost: number): boolean {
  for (let i = 0; i < cost; i++) if (!allow(key, max, 60_000)) return false;
  return true;
}

export async function POST(request: Request) {
  const actor = await authenticateMcp(request);
  if (!actor) return unauthorized();
  if (!limitsFor(actor.plan).mcp) {
    return json(403, { error: { code: "plan", message: "MCP is not part of this plan." } });
  }

  const body = await readJson(request, TECH_LIMITS.mcpRequestMaxBytes);
  if (body === TOO_LARGE) {
    return json(413, { error: { code: "too_large", message: "Request too large." } });
  }
  if (body === null) {
    return json(400, { jsonrpc: "2.0", id: null, error: { code: -32700, message: "Parse error" } });
  }
  const cost = Array.isArray(body) ? Math.max(body.length, 1) : 1;
  if (cost > TECH_LIMITS.mcpBatchMaxMessages) {
    return json(413, { error: { code: "batch_too_large", message: "Too many messages." } });
  }
  if (
    !spend(`mcp:${actor.tokenId}`, TECH_LIMITS.mcpRequestsPerMinute, cost) ||
    !spend(`mcp-ws:${actor.workspaceId}`, TECH_LIMITS.mcpRequestsPerMinutePerWorkspace, cost)
  ) {
    return json(
      429,
      { error: { code: "rate_limited", message: "Too many requests. Try again in a minute." } },
      { "Retry-After": "60" },
    );
  }

  const server = createMcpServer(createDeps(actor), {
    tokenId: actor.tokenId,
    workspaceId: actor.workspaceId,
  });
  const transport = new WebStandardStreamableHTTPServerTransport({
    sessionIdGenerator: undefined,
    enableJsonResponse: true,
  });
  await server.connect(transport);
  try {
    return await transport.handleRequest(request, { parsedBody: body });
  } finally {
    void server.close();
  }
}

/** Zustandsloser Server: kein SSE-Strom, keine Sitzungen. Ohne Token trotzdem der 401-Hinweis. */
async function notAllowed(request: Request): Promise<Response> {
  if (!(await authenticateMcp(request))) return unauthorized();
  return new Response(null, {
    status: 405,
    headers: { Allow: "POST", "Cache-Control": "no-store" },
  });
}

export const GET = notAllowed;
export const DELETE = notAllowed;
