import {
  TECH_LIMITS,
  boardTitleSchema,
  canEditBoard,
  canEditWhileLocked,
  hasWorkspaceRole,
  type BoardRole,
  type WorkspaceRole,
} from "@wytboard/shared";
import type * as Y from "yjs";
import { z } from "zod";
import {
  STICKY_COLORS,
  docShapes,
  draftFrame,
  draftMindmap,
  draftStickies,
  insertDrafted,
  insertStickiesIntoFrame,
  mindmapSize,
  outlineBoard,
  placementOffset,
  searchableTexts,
  shapeList,
  snippetAround,
  withAuthor,
  type BoardOutline,
  type MindOutline,
  type MindTree,
  type Shape,
} from "@/canvas/mcp-board";

/*
 * Werkzeuge des MCP-Servers (ADR-008), unabhängig vom SDK und von der Datenbank: Alles, was nach
 * außen geht, kommt über `McpDeps` – in Tests mit Dokumenten im Speicher, im Betrieb mit
 * Datenbank und Sync-Server (deps.ts). Jede Anfrage ist auf den Workspace des Tokens begrenzt;
 * Schreiben verlangt die Board-Rolle wie im Editor (ab Bearbeiten, Workshop-Sperre beachtet).
 */

export interface BoardRef {
  id: string;
  title: string;
  role: BoardRole;
  locked: boolean;
  updatedAt: Date;
}

export interface McpDeps {
  /** Person, für die Claude handelt – nur die Kennung (Autor neuer Stickies) */
  userId: string;
  /** Aktuelle Workspace-Rolle der Person (bei jeder Anfrage aus der Datenbank) */
  workspaceRole: WorkspaceRole;
  /** Basis für Links auf Boards */
  appUrl: string;
  /** Boards des Workspaces (ohne Papierkorb und Vorlagen), zuletzt geändert zuerst */
  listBoards(filter: { search?: string }): Promise<BoardRef[]>;
  findBoard(boardId: string): Promise<BoardRef | null>;
  /** Aktueller Stand – live vom Sync-Server, sonst der gespeicherte (live = false) */
  readBoard(board: BoardRef): Promise<{ shapes: Shape[]; live: boolean }>;
  /** Änderung über den Sync-Server; liefert die IDs neuer Formen, null = Ziel fehlt */
  writeBoard(board: BoardRef, change: (doc: Y.Doc) => string[] | null): Promise<string[] | null>;
  /** Gespeicherte Stände für die Suche */
  storedStates(boardIds: readonly string[]): Promise<Map<string, Uint8Array>>;
  /** Schreib-Budget des Workspaces (false = gerade zu viele Änderungen) */
  allowWrite(): boolean;
  /**
   * Neues Board im Workspace wie im Dashboard (createBoardAction): Plan-Limit, Startvorlage nach
   * Kennung (null = leer), angelegt von der Person. "limit" = Board-Limit des Plans erreicht.
   */
  createBoard(input: {
    title: string;
    template: StartTemplateSlug | null;
  }): Promise<{ board: BoardRef; limit?: undefined } | { board?: undefined; limit: number | null }>;
}

/**
 * Auswahl für create_board → Kennung der Startvorlage in packages/templates (gleiche Vorlagen wie
 * „Neues Board“ im Dashboard). blank = leeres Board ohne Inhalt.
 */
export const BOARD_TEMPLATES = { blank: null, kanban: "kanban", retro: "retro" } as const;
export type StartTemplateSlug = Exclude<
  (typeof BOARD_TEMPLATES)[keyof typeof BOARD_TEMPLATES],
  null
>;

/** Fehler, den Claude als Text sieht (ohne interne Details). */
export class ToolError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "ToolError";
  }
}

export interface ToolResult {
  [key: string]: unknown;
  content: { type: "text"; text: string }[];
  structuredContent?: Record<string, unknown>;
  isError?: boolean;
}

function clip(text: string): string {
  const max = TECH_LIMITS.mcpOutputMaxChars;
  return text.length > max ? `${text.slice(0, max - 40)}\n… (output shortened)` : text;
}

export const ok = (text: string, data: Record<string, unknown>): ToolResult => ({
  content: [{ type: "text", text: clip(text) }],
  structuredContent: data,
});

export const failure = (message: string): ToolResult => ({
  content: [{ type: "text", text: `Error: ${message}` }],
  isError: true,
});

// ---- Eingaben ----------------------------------------------------------------------------

const boardId = z.uuid().describe("Board id (from list_boards or search_boards)");
const coord = z.number().finite().min(-1_000_000).max(1_000_000);
const text = z.string().trim().min(1).max(TECH_LIMITS.textMaxLength);
const color = z.enum(STICKY_COLORS);
const sticky = z.object({
  text: text.describe("Text of the sticky note"),
  color: color.optional().describe(`Sticky colour, default yellow`),
});
const stickies = z.array(sticky).min(1).max(TECH_LIMITS.mcpStickiesPerCall);
const frameName = z.string().trim().min(1).max(TECH_LIMITS.frameNameMaxLength);
const nodeText = z.string().trim().min(1).max(500);
const nodeList = <T extends z.ZodType>(node: T) => z.array(node).min(1).max(20);
// Feste Tiefe statt Rekursion: übersichtliches JSON-Schema für Claude, Tiefe aus limits.ts (4)
const leaf = z.strictObject({ text: nodeText });
const level3 = z.strictObject({ text: nodeText, children: nodeList(leaf).optional() });
const level2 = z.strictObject({ text: nodeText, children: nodeList(level3).optional() });
const branch = z.strictObject({ text: nodeText, children: nodeList(level2).optional() });

export const inputs = {
  list_boards: {
    query: z.string().trim().max(200).optional().describe("Only boards whose title contains this"),
    limit: z.number().int().min(1).max(100).default(50),
    offset: z.number().int().min(0).default(0),
  },
  get_board: { board_id: boardId },
  summarize_board: { board_id: boardId },
  search_boards: {
    query: z.string().trim().min(2).max(200).describe("Text to find in board titles and content"),
    limit: z.number().int().min(1).max(TECH_LIMITS.mcpSearchResultsMax).default(10),
  },
  create_sticky: {
    board_id: boardId,
    stickies: stickies.describe(
      `One or more sticky notes (max ${TECH_LIMITS.mcpStickiesPerCall}), laid out in a grid`,
    ),
    frame_id: z
      .string()
      .min(1)
      .max(64)
      .optional()
      .describe("Put the stickies into this frame (id from get_board); the frame grows if needed"),
    x: coord.optional().describe("Left edge of the new stickies; default: right of the content"),
    y: coord.optional().describe("Top edge of the new stickies"),
  },
  create_frame: {
    board_id: boardId,
    name: frameName.describe("Frame title (frames also serve as presentation slides)"),
    stickies: z
      .array(sticky)
      .max(TECH_LIMITS.mcpStickiesPerCall)
      .optional()
      .describe("Sticky notes to place inside the frame"),
    x: coord.optional(),
    y: coord.optional(),
    width: z.number().finite().min(100).max(20_000).optional(),
    height: z.number().finite().min(100).max(20_000).optional(),
  },
  add_mindmap: {
    board_id: boardId,
    root: nodeText.describe("Central topic"),
    branches: nodeList(branch).describe(
      `Main branches with optional children (up to ${TECH_LIMITS.mcpMindmapMaxDepth} levels, ` +
        `max ${TECH_LIMITS.mcpMindmapMaxNodes} nodes)`,
    ),
    x: coord.optional(),
    y: coord.optional(),
  },
  create_board: {
    title: boardTitleSchema.describe(
      `Board title (1–${TECH_LIMITS.boardTitleMaxLength} characters, same limit as in the app)`,
    ),
    template: z
      .enum(Object.keys(BOARD_TEMPLATES) as [keyof typeof BOARD_TEMPLATES])
      .default("blank")
      .describe("Start template: blank (empty board), kanban (board with columns) or retro"),
  },
} as const;

type Args<K extends keyof typeof inputs> = z.infer<z.ZodObject<(typeof inputs)[K]>>;

// ---- Hilfen ------------------------------------------------------------------------------

const boardUrl = (deps: McpDeps, id: string) => `${deps.appUrl}/b/${id}`;
const day = (d: Date) => d.toISOString().slice(0, 10);
const quote = (s: string) => `“${s.replace(/\s+/g, " ").trim()}”`;

async function requireBoard(deps: McpDeps, id: string): Promise<BoardRef> {
  const board = await deps.findBoard(id);
  if (!board) throw new ToolError("Board not found in this workspace.");
  return board;
}

/** Schreiben wie im Editor: ab Bearbeiten, bei Workshop-Sperre nur der Board-Owner. */
function requireEditable(deps: McpDeps, board: BoardRef): void {
  if (!canEditWhileLocked(board.role, board.locked)) {
    throw new ToolError(
      canEditBoard(board.role)
        ? "The board is locked by a moderator – only the board owner can change it right now."
        : `No edit rights on this board (your role: ${board.role}).`,
    );
  }
  if (!deps.allowWrite()) {
    throw new ToolError("Too many changes in a short time. Wait a minute and try again.");
  }
}

function at(args: { x?: number; y?: number }) {
  return args.x !== undefined || args.y !== undefined
    ? { x: args.x ?? 0, y: args.y ?? 0 }
    : undefined;
}

// ---- Werkzeuge ---------------------------------------------------------------------------

export async function listBoardsTool(deps: McpDeps, args: Args<"list_boards">) {
  const all = await deps.listBoards({ search: args.query || undefined });
  const page = all.slice(args.offset, args.offset + args.limit);
  const hasMore = args.offset + page.length < all.length;
  const boards = page.map((b) => ({
    id: b.id,
    title: b.title,
    updated_at: b.updatedAt.toISOString(),
    role: b.role,
    locked: b.locked,
    url: boardUrl(deps, b.id),
  }));
  const lines = boards.map(
    (b) =>
      `- **${b.title}** — id \`${b.id}\`, updated ${b.updated_at.slice(0, 10)}, role ${b.role}${
        b.locked ? ", locked" : ""
      }`,
  );
  const head = all.length
    ? `${all.length} board(s)${hasMore ? ` (showing ${args.offset + 1}–${args.offset + page.length}, more with offset=${args.offset + page.length})` : ""}:`
    : "No boards found.";
  return ok([head, ...lines].join("\n"), {
    total: all.length,
    has_more: hasMore,
    next_offset: hasMore ? args.offset + page.length : null,
    boards,
  });
}

export async function getBoardTool(deps: McpDeps, args: Args<"get_board">) {
  const board = await requireBoard(deps, args.board_id);
  const { shapes, live } = await deps.readBoard(board);
  const listed = shapeList(shapes, TECH_LIMITS.mcpBoardShapesListed);
  const counts = outlineBoard(shapes).counts;
  const lines = [
    `# ${board.title}`,
    `id \`${board.id}\` · ${boardUrl(deps, board.id)} · role ${board.role}${board.locked ? " · locked" : ""} · updated ${day(board.updatedAt)}`,
    `${shapes.length} shape(s): ${
      Object.entries(counts)
        .map(([type, n]) => `${n} ${type}`)
        .join(", ") || "none"
    }`,
  ];
  if (!live)
    lines.push("(Stored state – the live board was not reachable; may lag a few seconds.)");
  lines.push("");
  for (const s of listed) {
    const extra = [
      "color" in s ? s.color : null,
      "frame_id" in s ? `in frame \`${s.frame_id}\`` : null,
    ].filter(Boolean);
    const label = "text" in s && s.text ? `: ${quote(s.text)}` : "";
    lines.push(
      `- ${s.type} \`${s.id}\` @ ${s.x},${s.y} ${s.w}×${s.h}${extra.length ? ` (${extra.join(", ")})` : ""}${label}`,
    );
  }
  if (shapes.length > listed.length) {
    lines.push(
      `… and ${shapes.length - listed.length} more shape(s) (use summarize_board for the content overview).`,
    );
  }
  return ok(lines.join("\n"), {
    board: {
      id: board.id,
      title: board.title,
      url: boardUrl(deps, board.id),
      role: board.role,
      locked: board.locked,
      updated_at: board.updatedAt.toISOString(),
    },
    live,
    shape_count: shapes.length,
    counts,
    shapes: listed,
    truncated: shapes.length > listed.length,
  });
}

function mindLines(node: MindOutline, depth: number, out: string[]): void {
  out.push(`${"  ".repeat(depth)}- ${node.text || "(empty)"}`);
  for (const child of node.children) mindLines(child, depth + 1, out);
}

/** Gliederung als Markdown – die Zusammenfassung schreibt Claude selbst. */
export function outlineMarkdown(title: string, outline: BoardOutline): string {
  const out: string[] = [`# ${title}`];
  const item = (i: { type: string; text: string; color?: string }) =>
    `- ${i.type === "sticky" ? `[sticky${i.color ? ` ${i.color}` : ""}] ` : i.type === "text" ? "" : `[${i.type}] `}${i.text.replace(/\s+/g, " ").trim()}`;
  for (const f of outline.frames) {
    out.push("", `## Frame: ${f.name || "(untitled)"}`);
    if (f.kanban) {
      for (const col of f.kanban) {
        out.push(
          `### ${col.name}`,
          ...(col.cards.length ? col.cards.map((c) => `- ${c}`) : ["- (empty)"]),
        );
      }
    } else if (f.items.length) out.push(...f.items.map(item));
    else out.push("- (empty)");
  }
  for (const m of outline.mindmaps) {
    out.push("", `## Mindmap: ${m.text || "(untitled)"}`);
    for (const child of m.children) mindLines(child, 0, out);
  }
  if (outline.free.length) out.push("", "## Outside frames", ...outline.free.map(item));
  if (outline.connectors.length) {
    out.push(
      "",
      "## Connections",
      ...outline.connectors.map(
        (c) => `- ${c.from || "?"} → ${c.to || "?"}${c.label ? ` (${c.label})` : ""}`,
      ),
    );
  }
  if (out.length === 1) out.push("", "The board is empty.");
  return out.join("\n");
}

export async function summarizeBoardTool(deps: McpDeps, args: Args<"summarize_board">) {
  const board = await requireBoard(deps, args.board_id);
  const { shapes, live } = await deps.readBoard(board);
  const outline = outlineBoard(shapes);
  const text = [
    outlineMarkdown(board.title, outline),
    "",
    `(Structured content of the board for you to summarise. ${shapes.length} shape(s)${live ? "" : ", stored state"}.)`,
  ].join("\n");
  return ok(text, {
    board: { id: board.id, title: board.title, url: boardUrl(deps, board.id) },
    live,
    ...outline,
  });
}

export async function searchBoardsTool(deps: McpDeps, args: Args<"search_boards">) {
  const query = args.query;
  const boards = await deps.listBoards({});
  const scanned = boards.slice(0, TECH_LIMITS.mcpSearchBoardsScanned);
  const states = await deps.storedStates(scanned.map((b) => b.id));
  const needle = query.toLowerCase();
  const results: {
    id: string;
    title: string;
    url: string;
    title_match: boolean;
    matches: { shape_id: string; type: string; snippet: string }[];
  }[] = [];
  for (const b of scanned) {
    const titleMatch = b.title.toLowerCase().includes(needle);
    const state = states.get(b.id);
    const matches = [];
    if (state) {
      for (const t of searchableTexts(state)) {
        const snippet = snippetAround(t.text, query);
        if (snippet) matches.push({ shape_id: t.id, type: t.type, snippet });
        if (matches.length >= 3) break;
      }
    }
    if (titleMatch || matches.length) {
      results.push({
        id: b.id,
        title: b.title,
        url: boardUrl(deps, b.id),
        title_match: titleMatch,
        matches,
      });
    }
    if (results.length >= args.limit) break;
  }
  const lines = results.flatMap((r) => [
    `- **${r.title}** — id \`${r.id}\`${r.title_match ? " (title)" : ""}`,
    ...r.matches.map((m) => `  - ${m.type}: ${m.snippet}`),
  ]);
  const note =
    boards.length > scanned.length
      ? ` Content of the ${scanned.length} most recently changed boards searched.`
      : "";
  return ok(
    results.length
      ? `${results.length} board(s) match ${quote(query)}:${note}\n${lines.join("\n")}`
      : `No board matches ${quote(query)}.${note}`,
    { query, results, scanned: scanned.length, total_boards: boards.length },
  );
}

function created(deps: McpDeps, board: BoardRef, ids: string[], what: string, extra = {}) {
  return ok(`Created ${what} on **${board.title}** (${boardUrl(deps, board.id)}).`, {
    board_id: board.id,
    url: boardUrl(deps, board.id),
    created_ids: ids,
    ...extra,
  });
}

export async function createStickyTool(deps: McpDeps, args: Args<"create_sticky">) {
  const board = await requireBoard(deps, args.board_id);
  requireEditable(deps, board);
  const ids = await deps.writeBoard(board, (doc) => {
    if (args.frame_id)
      return insertStickiesIntoFrame(doc, args.frame_id, args.stickies, deps.userId);
    const drafted = withAuthor(draftStickies(args.stickies), deps.userId);
    return insertDrafted(doc, drafted, placementOffset(docShapes(doc), drafted, at(args)));
  });
  if (!ids) {
    throw new ToolError(
      "Frame not found on this board (use get_board for frame ids; Kanban frames are not supported).",
    );
  }
  return created(deps, board, ids, `${ids.length} sticky note(s)`);
}

export async function createFrameTool(deps: McpDeps, args: Args<"create_frame">) {
  const board = await requireBoard(deps, args.board_id);
  requireEditable(deps, board);
  const drafted = withAuthor(
    draftFrame(args.name, args.stickies ?? [], { w: args.width, h: args.height }),
    deps.userId,
  );
  const ids = await deps.writeBoard(board, (doc) =>
    insertDrafted(doc, drafted, placementOffset(docShapes(doc), drafted, at(args))),
  );
  const [frameId, ...stickyIds] = ids ?? [];
  return created(
    deps,
    board,
    ids ?? [],
    `frame ${quote(args.name)}${stickyIds.length ? ` with ${stickyIds.length} sticky note(s)` : ""}`,
    {
      frame_id: frameId,
    },
  );
}

export async function addMindmapTool(deps: McpDeps, args: Args<"add_mindmap">) {
  const board = await requireBoard(deps, args.board_id);
  const size = mindmapSize(args.branches as MindTree[]);
  if (size.nodes > TECH_LIMITS.mcpMindmapMaxNodes) {
    throw new ToolError(`Too many nodes (${size.nodes}, max ${TECH_LIMITS.mcpMindmapMaxNodes}).`);
  }
  requireEditable(deps, board);
  const drafted = draftMindmap(args.root, args.branches as MindTree[]);
  const ids = await deps.writeBoard(board, (doc) =>
    insertDrafted(doc, drafted, placementOffset(docShapes(doc), drafted, at(args))),
  );
  return created(
    deps,
    board,
    ids ?? [],
    `mind map ${quote(args.root)} with ${size.nodes} node(s)`,
    {
      root_id: ids?.[0],
    },
  );
}

export async function createBoardTool(deps: McpDeps, args: Args<"create_board">) {
  // Wie im Dashboard: Boards legen Mitglieder an, Gäste nicht (requireRole "member")
  if (!hasWorkspaceRole(deps.workspaceRole, "member")) {
    throw new ToolError(
      `No rights to create boards in this workspace (your workspace role: ${deps.workspaceRole}).`,
    );
  }
  if (!deps.allowWrite()) {
    throw new ToolError("Too many changes in a short time. Wait a minute and try again.");
  }
  const result = await deps.createBoard({
    title: args.title,
    template: BOARD_TEMPLATES[args.template],
  });
  if (!result.board) {
    throw new ToolError(
      `This workspace has reached its board limit${result.limit !== null ? ` (${result.limit} boards on its plan)` : ""}. Move a board to the trash first.`,
    );
  }
  const { board } = result;
  const url = boardUrl(deps, board.id);
  return ok(
    `Created board **${board.title}**${args.template === "blank" ? "" : ` from the ${args.template} template`} (${url}), id \`${board.id}\`, your role ${board.role}.`,
    { board_id: board.id, title: board.title, url, role: board.role, template: args.template },
  );
}

/** Beschreibung je Werkzeug (englisch: Claude wählt danach aus; Antworten in Nutzersprache). */
export const TOOLS = {
  list_boards: {
    title: "List boards",
    description:
      "Lists the boards of the wytboard workspace this connection belongs to, most recently changed first, with id, title, last change and your role (owner, editor, commenter, viewer). Optional title filter and paging.",
    readOnly: true,
    run: listBoardsTool,
  },
  get_board: {
    title: "Get board",
    description: `Returns one board: title, link, your role, shape counts and up to ${TECH_LIMITS.mcpBoardShapesListed} shapes with id, type, position, size, colour, text and frame. Use it to find frame ids or free space before adding content.`,
    readOnly: true,
    run: getBoardTool,
  },
  summarize_board: {
    title: "Board content for a summary",
    description:
      "Returns the structured content of a board as an outline – frames with their sticky notes and texts, Kanban columns with cards, mind maps as trees, content outside frames and connections between shapes. wytboard does not call an AI: summarise it yourself.",
    readOnly: true,
    run: summarizeBoardTool,
  },
  search_boards: {
    title: "Search boards",
    description: `Searches board titles and board content (sticky notes, texts, shapes, frame names, arrow labels) in this workspace only. Content of the ${TECH_LIMITS.mcpSearchBoardsScanned} most recently changed boards is searched; may lag a few seconds behind open boards.`,
    readOnly: true,
    run: searchBoardsTool,
  },
  create_sticky: {
    title: "Create sticky notes",
    description: `Adds one or more sticky notes (max ${TECH_LIMITS.mcpStickiesPerCall}, colours ${STICKY_COLORS.join(", ")}) to a board – in a grid to the right of the existing content, at x/y, or inside a frame. Appears live for everyone who has the board open. Needs edit rights.`,
    readOnly: false,
    run: createStickyTool,
  },
  create_frame: {
    title: "Create frame",
    description:
      "Adds a named frame (an area that groups content and works as a presentation slide), optionally filled with sticky notes. Placed to the right of the existing content unless x/y is given; size follows the content unless width/height is given. Needs edit rights.",
    readOnly: false,
    run: createFrameTool,
  },
  add_mindmap: {
    title: "Add mind map",
    description: `Adds a mind map with automatic layout: a central topic and branches with up to ${TECH_LIMITS.mcpMindmapMaxDepth} levels (max ${TECH_LIMITS.mcpMindmapMaxNodes} nodes). Branches alternate right and left with their own colours; people can keep editing it with Tab/Enter. Needs edit rights.`,
    readOnly: false,
    run: addMindmapTool,
  },
  create_board: {
    title: "Create board",
    description: `Creates a new board in the wytboard workspace this connection belongs to – empty or from the kanban or retro start template – and returns its id, title, link and your role. Title up to ${TECH_LIMITS.boardTitleMaxLength} characters. Needs workspace member rights (not for guests).`,
    readOnly: false,
    run: createBoardTool,
  },
} as const;

export type ToolName = keyof typeof TOOLS;
