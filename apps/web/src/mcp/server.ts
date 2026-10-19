import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { LiveBoardError, type LiveBoardErrorCode } from "./live-board";
import {
  failure,
  inputs,
  TOOLS,
  ToolError,
  type McpDeps,
  type ToolName,
  type ToolResult,
} from "./tools";

/*
 * MCP-Server von wytboard (ADR-008). Zustandslos: ein Server je Anfrage, gebunden an die Person
 * und den Workspace des Tokens. Protokolliert wird je Werkzeug nur, was es war, für welchen
 * Workspace und welches Token, ob es klappte und wie lange es dauerte – nie Inhalte, Titel oder
 * Personen (CLAUDE.md, Regel 5).
 */

export interface McpAudit {
  /** `api:<id>` bzw. `oauth:<id>` */
  tokenId: string;
  workspaceId: string;
}

const LIVE_ERRORS: Record<LiveBoardErrorCode, string> = {
  unreachable: "The board service is not reachable right now. Please try again in a moment.",
  timeout: "The board service did not answer in time. Please try again in a moment.",
  forbidden: "No access to this board.",
  too_large: "The board would get too large – the change was not saved.",
  rejected: "The change was not accepted (no edit rights or the board is locked by a moderator).",
};

const INSTRUCTIONS =
  "wytboard is a collaborative online whiteboard. This connection belongs to one workspace. " +
  "Use list_boards or search_boards to find a board id, get_board for shapes and frame ids, " +
  "summarize_board for an outline you can summarise. create_sticky, create_frame and " +
  "add_mindmap add content live for everyone who has the board open; they need edit rights. " +
  "create_board creates a new board (empty, kanban or retro) and returns its id and link. " +
  "Answer in the user's language.";

async function run(
  name: ToolName,
  args: Record<string, unknown>,
  deps: McpDeps,
  audit: McpAudit,
): Promise<ToolResult> {
  const started = Date.now();
  let result: ToolResult;
  try {
    const tool = TOOLS[name] as { run: (d: McpDeps, a: unknown) => Promise<ToolResult> };
    result = await tool.run(deps, args);
  } catch (error) {
    if (error instanceof ToolError) result = failure(error.message);
    else if (error instanceof LiveBoardError) result = failure(LIVE_ERRORS[error.code]);
    else {
      console.error("[mcp] Werkzeug fehlgeschlagen", {
        tool: name,
        error: error instanceof Error ? error.name : "unknown",
      });
      result = failure("Internal error. Please try again later.");
    }
  }
  console.info(
    `[mcp] ${JSON.stringify({
      tool: name,
      workspace: audit.workspaceId,
      token: audit.tokenId,
      board:
        typeof args.board_id === "string"
          ? args.board_id
          : typeof result.structuredContent?.board_id === "string"
            ? result.structuredContent.board_id
            : undefined,
      ok: !result.isError,
      ms: Date.now() - started,
    })}`,
  );
  return result;
}

export function createMcpServer(deps: McpDeps, audit: McpAudit): McpServer {
  const server = new McpServer(
    { name: "wytboard", version: "1.0.0" },
    { instructions: INSTRUCTIONS },
  );
  for (const name of Object.keys(TOOLS) as ToolName[]) {
    const tool = TOOLS[name];
    server.registerTool(
      name,
      {
        title: tool.title,
        description: tool.description,
        inputSchema: inputs[name],
        annotations: {
          title: tool.title,
          readOnlyHint: tool.readOnly,
          destructiveHint: false,
          idempotentHint: tool.readOnly,
          openWorldHint: false,
        },
      },
      ((args: Record<string, unknown>) => run(name, args, deps, audit)) as never,
    );
  }
  return server;
}
