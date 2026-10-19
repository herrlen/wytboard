import {
  createBoard,
  getBoard,
  getBoardDocument,
  getBoardDocuments,
  getBoardMemberRole,
  listBoardMemberRoles,
  LimitError,
  listBoards,
  type McpActor,
} from "@wytboard/db";
import { PLAN_LIMITS, TECH_LIMITS, effectiveBoardRole } from "@wytboard/shared";
import { signTicket } from "@wytboard/shared/ticket";
import { templateDocument } from "@/canvas/board-content";
import { docShapes, stateShapes } from "@/canvas/mcp-board";
import { db } from "@/lib/db";
import { env } from "@/lib/env";
import { allow } from "@/lib/rate-limit";
import { LiveBoardError, openLiveBoard } from "./live-board";
import type { BoardRef, McpDeps } from "./tools";

/** Adresse des Sync-Servers aus Sicht der Web-App (im Stack intern, sonst öffentlich). */
export const syncBaseUrl = () => env.SYNC_INTERNAL_URL ?? env.NEXT_PUBLIC_SYNC_URL;

/**
 * Anbindung der Werkzeuge an Datenbank und Sync-Server für eine handelnde Person. Jede Abfrage
 * mit der workspaceId des Tokens (Regel 1); Board-Rollen wie in der Web-App.
 */
export function createDeps(actor: McpActor): McpDeps {
  const ws = actor.workspaceId;

  async function connect(board: BoardRef) {
    const ticket = signTicket(
      { boardId: board.id, workspaceId: ws, role: board.role, sub: actor.userId, name: "Claude" },
      env.SYNC_SECRET,
    );
    return openLiveBoard({ url: syncBaseUrl(), boardId: board.id, ticket });
  }

  return {
    userId: actor.userId,
    workspaceRole: actor.workspaceRole,
    appUrl: env.APP_URL,

    async listBoards(filter) {
      const [rows, roles] = await Promise.all([
        listBoards(db, ws, actor.userId, filter.search ? { search: filter.search } : {}),
        listBoardMemberRoles(db, ws, actor.userId),
      ]);
      // locked steht nicht in der Liste – für die Übersicht reicht die Rolle
      return rows.map((b) => ({
        id: b.id,
        title: b.title,
        role: effectiveBoardRole(actor.workspaceRole, roles.get(b.id)),
        locked: false,
        updatedAt: b.updatedAt,
      }));
    },

    async findBoard(boardId) {
      const board = await getBoard(db, ws, boardId);
      if (!board || board.deletedAt || board.isTemplate) return null;
      const memberRole = await getBoardMemberRole(db, ws, board.id, actor.userId);
      return {
        id: board.id,
        title: board.title,
        role: effectiveBoardRole(actor.workspaceRole, memberRole),
        locked: board.locked,
        updatedAt: board.updatedAt,
      };
    },

    async readBoard(board) {
      try {
        const live = await connect(board);
        try {
          return { shapes: docShapes(live.doc), live: true };
        } finally {
          live.close();
        }
      } catch (error) {
        // Ohne Zugang kein Rückfall auf den gespeicherten Stand
        if (error instanceof LiveBoardError && error.code === "forbidden") throw error;
        return { shapes: stateShapes(await getBoardDocument(db, ws, board.id)), live: false };
      }
    },

    async writeBoard(board, change) {
      const live = await connect(board);
      try {
        return await live.write(change);
      } finally {
        live.close();
      }
    },

    storedStates: (boardIds) => getBoardDocuments(db, ws, boardIds),

    async createBoard({ title, template }) {
      // Gleicher Weg wie createBoardAction im Dashboard: Startvorlage als Yjs-Stand, Plan-Limit
      // in der Transaktion von createBoard, angelegt von der Person
      const document = template ? templateDocument(template) : null;
      if (template && !document) throw new Error("unknown start template");
      try {
        const row = await createBoard(db, {
          workspaceId: ws,
          plan: actor.plan,
          title,
          createdBy: actor.userId,
          content: document ? { document } : undefined,
        });
        return {
          board: {
            id: row.id,
            title: row.title,
            // Neues Board ohne board_member-Eintrag: Rolle aus dem Workspace wie in der App
            role: effectiveBoardRole(actor.workspaceRole, null),
            locked: row.locked,
            updatedAt: row.updatedAt,
          },
        };
      } catch (error) {
        if (error instanceof LimitError) return { limit: PLAN_LIMITS[actor.plan].editableBoards };
        throw error;
      }
    },

    allowWrite: () => allow(`mcp-write:${ws}`, TECH_LIMITS.mcpWritesPerMinutePerWorkspace, 60_000),
  };
}
