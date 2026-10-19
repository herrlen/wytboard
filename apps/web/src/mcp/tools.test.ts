import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { InMemoryTransport } from "@modelcontextprotocol/sdk/inMemory.js";
import { describe, expect, it, vi } from "vitest";
import * as Y from "yjs";
import { z } from "zod";
import { TECH_LIMITS, type BoardRole, type WorkspaceRole } from "@wytboard/shared";
import { findTemplate } from "@wytboard/templates";
import {
  docShapes,
  draftFrame,
  draftMindmap,
  draftStickies,
  insertDrafted,
} from "@/canvas/mcp-board";
import { createMcpServer } from "./server";
import {
  addMindmapTool,
  BOARD_TEMPLATES,
  createBoardTool,
  createFrameTool,
  createStickyTool,
  getBoardTool,
  inputs,
  listBoardsTool,
  searchBoardsTool,
  summarizeBoardTool,
  ToolError,
  type BoardRef,
  type McpDeps,
} from "./tools";

const A = "11111111-1111-4111-8111-111111111111";
const B = "22222222-2222-4222-8222-222222222222";
const MISSING = "33333333-3333-4333-8333-333333333333";

interface FakeBoard extends BoardRef {
  doc: Y.Doc;
}

/** Werkzeuge gegen Dokumente im Speicher – der Sync-Server wird durch direktes Schreiben ersetzt. */
function fakeDeps(
  boards: FakeBoard[],
  options: { allowWrite?: boolean; workspaceRole?: WorkspaceRole; boardLimit?: number } = {},
) {
  const writes: string[] = [];
  const created: { title: string; template: string | null }[] = [];
  const deps: McpDeps = {
    userId: "user-1",
    workspaceRole: options.workspaceRole ?? "owner",
    appUrl: "https://app.example",
    async listBoards({ search }) {
      return boards.filter((b) => !search || b.title.toLowerCase().includes(search.toLowerCase()));
    },
    async findBoard(id) {
      return boards.find((b) => b.id === id) ?? null;
    },
    async readBoard(board) {
      return { shapes: docShapes((board as FakeBoard).doc), live: true };
    },
    async writeBoard(board, change) {
      writes.push(board.id);
      return change((board as FakeBoard).doc);
    },
    async storedStates(ids) {
      return new Map(
        boards.filter((b) => ids.includes(b.id)).map((b) => [b.id, Y.encodeStateAsUpdate(b.doc)]),
      );
    },
    allowWrite: () => options.allowWrite ?? true,
    async createBoard(input) {
      if (options.boardLimit !== undefined && boards.length >= options.boardLimit) {
        return { limit: options.boardLimit };
      }
      created.push(input);
      const b = board(crypto.randomUUID(), input.title, "owner");
      boards.push(b);
      return { board: b };
    },
  };
  return { deps, writes, created };
}

function board(id: string, title: string, role: BoardRole = "editor", locked = false): FakeBoard {
  return { id, title, role, locked, updatedAt: new Date("2026-10-19T10:00:00Z"), doc: new Y.Doc() };
}

const parse = <K extends keyof typeof inputs>(name: K, args: unknown) =>
  z.object(inputs[name]).parse(args) as never;

describe("list_boards", () => {
  it("listet mit Rolle und Link, filtert und blättert", async () => {
    const { deps } = fakeDeps([board(A, "Retro Q4", "viewer"), board(B, "Kampagne")]);
    const all = await listBoardsTool(deps, parse("list_boards", {}));
    expect(all.structuredContent).toMatchObject({ total: 2, has_more: false });
    expect(all.content[0]!.text).toContain("Retro Q4");
    expect(all.content[0]!.text).toContain("role viewer");
    const page = await listBoardsTool(deps, parse("list_boards", { limit: 1 }));
    expect(page.structuredContent).toMatchObject({ has_more: true, next_offset: 1 });
    const found = await listBoardsTool(deps, parse("list_boards", { query: "kamp" }));
    expect((found.structuredContent!.boards as { url: string }[])[0]!.url).toBe(
      `https://app.example/b/${B}`,
    );
  });
});

describe("create_sticky", () => {
  it("legt Stickies rechts neben vorhandenem Inhalt an, mit Autor", async () => {
    const b = board(A, "Retro");
    insertDrafted(b.doc, draftStickies([{ text: "Alt" }]), { x: 0, y: 0 });
    const { deps } = fakeDeps([b]);
    const result = await createStickyTool(
      deps,
      parse("create_sticky", {
        board_id: A,
        stickies: [{ text: "Neu 1", color: "green" }, { text: "Neu 2" }],
      }),
    );
    const ids = result.structuredContent!.created_ids as string[];
    expect(ids).toHaveLength(2);
    const shapes = docShapes(b.doc);
    const old = shapes.find((s) => s.type === "sticky" && s.text === "Alt")!;
    const added = shapes.filter((s) => ids.includes(s.id));
    expect(added.map((s) => (s.type === "sticky" ? [s.text, s.color, s.authorId] : null))).toEqual([
      ["Neu 1", "green", "user-1"],
      ["Neu 2", "yellow", "user-1"],
    ]);
    expect(Math.min(...added.map((s) => s.x))).toBeGreaterThan(old.x + old.w);
  });

  it("an x/y und in einen Frame (Frame wächst mit)", async () => {
    const b = board(A, "Retro");
    const [frameId] = insertDrafted(b.doc, draftFrame("Ideen", []), { x: 100, y: 100 });
    const { deps } = fakeDeps([b]);
    const placed = await createStickyTool(
      deps,
      parse("create_sticky", { board_id: A, stickies: [{ text: "Hier" }], x: -500, y: 40 }),
    );
    const here = docShapes(b.doc).find((s) =>
      (placed.structuredContent!.created_ids as string[]).includes(s.id),
    )!;
    expect([here.x, here.y]).toEqual([-500, 40]);

    const before = docShapes(b.doc).find((s) => s.id === frameId)!;
    const inFrame = await createStickyTool(
      deps,
      parse("create_sticky", {
        board_id: A,
        frame_id: frameId,
        stickies: Array.from({ length: 6 }, (_, i) => ({ text: `F${i}` })),
      }),
    );
    const ids = inFrame.structuredContent!.created_ids as string[];
    const shapes = docShapes(b.doc);
    expect(shapes.filter((s) => ids.includes(s.id)).every((s) => s.parentId === frameId)).toBe(
      true,
    );
    const after = shapes.find((s) => s.id === frameId)!;
    expect(after.h).toBeGreaterThan(before.h);
    const bottom = Math.max(...shapes.filter((s) => ids.includes(s.id)).map((s) => s.y + s.h));
    expect(after.y + after.h).toBeGreaterThanOrEqual(bottom);

    await expect(
      createStickyTool(
        deps,
        parse("create_sticky", {
          board_id: A,
          frame_id: "gibt-es-nicht",
          stickies: [{ text: "x" }],
        }),
      ),
    ).rejects.toBeInstanceOf(ToolError);
  });

  it("Rechte wie im Editor: Ansehen nein, gesperrt nur Owner, Budget", async () => {
    const viewer = board(A, "Nur lesen", "viewer");
    const locked = board(B, "Gesperrt", "editor", true);
    const { deps, writes } = fakeDeps([viewer, locked]);
    const args = (id: string) =>
      parse("create_sticky", { board_id: id, stickies: [{ text: "x" }] });
    await expect(createStickyTool(deps, args(A))).rejects.toThrow(/No edit rights/);
    await expect(createStickyTool(deps, args(B))).rejects.toThrow(/locked/);
    await expect(createStickyTool(deps, args(MISSING))).rejects.toThrow(/not found/);
    expect(writes).toEqual([]);

    const owner = board(A, "Owner", "owner", true);
    expect((await createStickyTool(fakeDeps([owner]).deps, args(A))).isError).toBeUndefined();
    const busy = fakeDeps([board(A, "Voll")], { allowWrite: false });
    await expect(createStickyTool(busy.deps, args(A))).rejects.toThrow(/Too many changes/);
  });

  it("Eingaben aus limits.ts", () => {
    const schema = z.object(inputs.create_sticky);
    const many = Array.from({ length: TECH_LIMITS.mcpStickiesPerCall + 1 }, () => ({ text: "x" }));
    expect(schema.safeParse({ board_id: A, stickies: many }).success).toBe(false);
    expect(schema.safeParse({ board_id: A, stickies: [] }).success).toBe(false);
    expect(schema.safeParse({ board_id: A, stickies: [{ text: "x", color: "red" }] }).success).toBe(
      false,
    );
    expect(
      schema.safeParse({
        board_id: A,
        stickies: [{ text: "x".repeat(TECH_LIMITS.textMaxLength + 1) }],
      }).success,
    ).toBe(false);
    expect(schema.safeParse({ board_id: "kein-uuid", stickies: [{ text: "x" }] }).success).toBe(
      false,
    );
  });
});

describe("create_frame und add_mindmap", () => {
  it("Frame mit Stickies darin", async () => {
    const b = board(A, "Leer");
    const { deps } = fakeDeps([b]);
    const result = await createFrameTool(
      deps,
      parse("create_frame", {
        board_id: A,
        name: "Ideen",
        stickies: [{ text: "a" }, { text: "b" }],
      }),
    );
    const frameId = result.structuredContent!.frame_id as string;
    const shapes = docShapes(b.doc);
    const frame = shapes.find((s) => s.id === frameId)!;
    expect(frame).toMatchObject({ type: "frame", name: "Ideen", x: 0, y: 0 });
    expect(shapes.filter((s) => s.type === "sticky").every((s) => s.parentId === frameId)).toBe(
      true,
    );
  });

  it("Mindmap mit Ästen; zu viele Knoten werden abgelehnt", async () => {
    const b = board(A, "Plan");
    const { deps } = fakeDeps([b]);
    await addMindmapTool(
      deps,
      parse("add_mindmap", {
        board_id: A,
        root: "Launch",
        branches: [{ text: "Marketing", children: [{ text: "Social" }] }, { text: "Vertrieb" }],
      }),
    );
    const summary = await summarizeBoardTool(deps, parse("summarize_board", { board_id: A }));
    expect(summary.content[0]!.text).toContain("## Mindmap: Launch");
    expect(summary.content[0]!.text).toMatch(/- Marketing\n {2}- Social\n- Vertrieb/);

    const branches = Array.from({ length: 20 }, (_, i) => ({
      text: `Ast ${i}`,
      children: Array.from({ length: 5 }, (_, j) => ({ text: `${i}.${j}` })),
    }));
    await expect(
      addMindmapTool(deps, parse("add_mindmap", { board_id: A, root: "Zu groß", branches })),
    ).rejects.toThrow(/Too many nodes/);
    // Tiefer als vier Ebenen lässt schon das Schema nicht zu
    const deep = {
      text: "1",
      children: [
        {
          text: "2",
          children: [{ text: "3", children: [{ text: "4", children: [{ text: "5" }] }] }],
        },
      ],
    };
    expect(
      z.object(inputs.add_mindmap).safeParse({ board_id: A, root: "r", branches: [deep] }).success,
    ).toBe(false);
  });
});

describe("get_board, summarize_board, search_boards", () => {
  function filled() {
    const b = board(A, "Retro Q4");
    insertDrafted(
      b.doc,
      draftFrame("Gut gelaufen", [{ text: "Schnelle Releases" }, { text: "Teamgeist" }]),
      { x: 0, y: 0 },
    );
    insertDrafted(b.doc, draftStickies([{ text: "Frei schwebend", color: "pink" }]), {
      x: 2000,
      y: 0,
    });
    insertDrafted(b.doc, draftMindmap("Ziele", [{ text: "Qualität" }]), { x: 0, y: 2000 });
    return b;
  }

  it("get_board listet Formen mit Frame-Zugehörigkeit", async () => {
    const b = filled();
    const { deps } = fakeDeps([b]);
    const result = await getBoardTool(deps, parse("get_board", { board_id: A }));
    const shapes = result.structuredContent!.shapes as {
      type: string;
      text?: string;
      frame_id?: string;
    }[];
    expect(shapes.find((s) => s.text === "Teamgeist")?.frame_id).toBeTruthy();
    expect(shapes.find((s) => s.text === "Frei schwebend")?.frame_id).toBeUndefined();
    expect(result.content[0]!.text).toContain("# Retro Q4");
    expect(result.structuredContent).toMatchObject({ live: true, truncated: false });
  });

  it("summarize_board gliedert ohne KI", async () => {
    const { deps } = fakeDeps([filled()]);
    const text = (await summarizeBoardTool(deps, parse("summarize_board", { board_id: A })))
      .content[0]!.text;
    expect(text).toContain("## Frame: Gut gelaufen");
    expect(text).toContain("- [sticky yellow] Schnelle Releases");
    expect(text).toContain("## Outside frames\n- [sticky pink] Frei schwebend");
    expect(text).toContain("## Mindmap: Ziele\n- Qualität");
  });

  it("search_boards findet Titel und Inhalte – nur in den Boards des Workspaces", async () => {
    const other = board(B, "Kampagne");
    insertDrafted(other.doc, draftStickies([{ text: "Releases planen für Q1" }]), { x: 0, y: 0 });
    const { deps } = fakeDeps([filled(), other]);
    const result = await searchBoardsTool(deps, parse("search_boards", { query: "releases" }));
    const results = result.structuredContent!.results as {
      id: string;
      matches: { snippet: string }[];
    }[];
    expect(results.map((r) => r.id).sort()).toEqual([A, B].sort());
    expect(results.find((r) => r.id === A)!.matches[0]!.snippet).toContain("Schnelle Releases");
    const title = await searchBoardsTool(deps, parse("search_boards", { query: "Retro" }));
    expect(title.structuredContent!.results).toEqual([
      expect.objectContaining({ id: A, title_match: true }),
    ]);
    const none = await searchBoardsTool(deps, parse("search_boards", { query: "gibtsnicht" }));
    expect(none.content[0]!.text).toContain("No board matches");
  });
});

describe("create_board", () => {
  it("legt ein Board an und liefert ID, Titel, Link und Rolle; Vorlagen wie im Dashboard", async () => {
    const boards: FakeBoard[] = [];
    const { deps, created } = fakeDeps(boards);
    const result = await createBoardTool(deps, parse("create_board", { title: "  Sprint 12  " }));
    const data = result.structuredContent as Record<string, string>;
    expect(data.board_id).toMatch(/^[0-9a-f-]{36}$/);
    expect(data).toMatchObject({
      title: "Sprint 12",
      url: `https://app.example/b/${data.board_id}`,
      role: "owner",
      template: "blank",
    });
    expect(result.isError).toBeUndefined();
    await createBoardTool(deps, parse("create_board", { title: "Retro", template: "retro" }));
    await createBoardTool(deps, parse("create_board", { title: "Flow", template: "kanban" }));
    expect(created).toEqual([
      { title: "Sprint 12", template: null },
      { title: "Retro", template: "retro" },
      { title: "Flow", template: "kanban" },
    ]);
    // Jede Auswahl ist eine vorhandene Startvorlage aus packages/templates
    for (const slug of Object.values(BOARD_TEMPLATES)) {
      if (slug) expect(findTemplate(slug)?.slug).toBe(slug);
    }
    const listed = await listBoardsTool(deps, parse("list_boards", {}));
    expect(listed.structuredContent).toMatchObject({ total: 3 });
  });

  it("leerer oder zu langer Titel und unbekannte Vorlage scheitern am Schema", () => {
    const schema = z.object(inputs.create_board);
    expect(schema.safeParse({ title: "" }).success).toBe(false);
    expect(schema.safeParse({ title: "   " }).success).toBe(false);
    expect(schema.safeParse({}).success).toBe(false);
    const max = TECH_LIMITS.boardTitleMaxLength;
    expect(schema.safeParse({ title: "x".repeat(max) }).success).toBe(true);
    expect(schema.safeParse({ title: "x".repeat(max + 1) }).success).toBe(false);
    expect(schema.safeParse({ title: "a", template: "swot" }).success).toBe(false);
  });

  it("Gäste legen keine Boards an; Plan-Limit und Schreib-Budget greifen", async () => {
    const guest = fakeDeps([], { workspaceRole: "guest" });
    await expect(
      createBoardTool(guest.deps, parse("create_board", { title: "Neu" })),
    ).rejects.toThrow(/No rights to create boards .*guest/);
    expect(guest.created).toEqual([]);
    const member = fakeDeps([], { workspaceRole: "member" });
    await expect(
      createBoardTool(member.deps, parse("create_board", { title: "Neu" })),
    ).resolves.toMatchObject({ structuredContent: { title: "Neu" } });
    const full = fakeDeps([board(A, "1"), board(B, "2")], { boardLimit: 2 });
    await expect(
      createBoardTool(full.deps, parse("create_board", { title: "Drei" })),
    ).rejects.toThrow(/board limit \(2 boards/);
    const busy = fakeDeps([], { allowWrite: false });
    await expect(createBoardTool(busy.deps, parse("create_board", { title: "x" }))).rejects.toThrow(
      /Too many changes/,
    );
  });

  it("über das MCP-Protokoll: Fehler kommen als isError zurück, nicht als Ausnahme", async () => {
    vi.spyOn(console, "info").mockImplementation(() => {});
    async function connect(deps: McpDeps) {
      const server = createMcpServer(deps, { tokenId: "api:test", workspaceId: "ws" });
      const client = new Client({ name: "test", version: "1" });
      const [a, b] = InMemoryTransport.createLinkedPair();
      await Promise.all([server.connect(a), client.connect(b)]);
      return client;
    }
    const owner = await connect(fakeDeps([]).deps);
    const tools = await owner.listTools();
    const tool = tools.tools.find((t) => t.name === "create_board")!;
    expect(tool.description).toMatch(/Needs workspace member rights/);
    expect(tool.annotations).toMatchObject({ readOnlyHint: false, destructiveHint: false });
    const ok = await owner.callTool({ name: "create_board", arguments: { title: "Planung" } });
    expect(ok.isError).toBeFalsy();
    expect(ok.structuredContent).toMatchObject({ title: "Planung", role: "owner" });
    const empty = await owner.callTool({ name: "create_board", arguments: { title: "" } });
    expect(empty.isError).toBe(true);
    const guest = await connect(fakeDeps([], { workspaceRole: "guest" }).deps);
    const denied = await guest.callTool({ name: "create_board", arguments: { title: "Planung" } });
    expect(denied).toMatchObject({ isError: true });
    expect((denied.content as { text: string }[])[0]!.text).toMatch(
      /^Error: No rights to create boards/,
    );
  });
});
