import { and, eq, sql } from "drizzle-orm";
import { TECH_LIMITS } from "@wytboard/shared";
import type { Database } from "../client.js";
import { board, boardDocument } from "../schema/index.js";
import { workspaceStorageBytes } from "./assets.js";
import { insertVersion, lastVersionAt } from "./versions.js";

export interface SaveOptions {
  /**
   * Stündliche Version (Sprint 5b): Ist die letzte Version älter als `everyMs`, wird der neue
   * Stand in derselben Transaktion als Version gesichert. `countShapes` zählt die Formen
   * (dieses Paket kennt Yjs nicht).
   */
  snapshot?: { countShapes: (state: Uint8Array) => number; everyMs?: number; now?: Date };
}

/** Gespeicherter Yjs-Stand eines Boards oder null (neues Board). */
export async function getBoardDocument(
  db: Database,
  workspaceId: string,
  boardId: string,
): Promise<Uint8Array | null> {
  const [row] = await db
    .select({ state: boardDocument.state })
    .from(boardDocument)
    .where(and(eq(boardDocument.workspaceId, workspaceId), eq(boardDocument.boardId, boardId)))
    .limit(1);
  return row?.state ?? null;
}

/**
 * Speichert einen neuen Stand. `merge` bekommt den gespeicherten Stand und liefert den neuen –
 * so führt der Aufrufer Yjs-Updates zusammen, ohne dass dieses Paket Yjs kennt. Die Board-Zeile
 * wird gesperrt, damit parallele Speicherungen (zwei Tabs) nacheinander zusammenführen.
 * Liefert false, wenn es das Board im Workspace nicht gibt.
 */
export async function saveBoardDocument(
  db: Database,
  workspaceId: string,
  boardId: string,
  merge: (current: Uint8Array | null) => Uint8Array,
  options: SaveOptions = {},
): Promise<boolean> {
  return db.transaction(async (tx) => {
    const locked = await tx.execute(
      sql`select id from board where id = ${boardId} and workspace_id = ${workspaceId} and deleted_at is null for update`,
    );
    if (locked.length === 0) return false;
    const [row] = await tx
      .select({ state: boardDocument.state })
      .from(boardDocument)
      .where(and(eq(boardDocument.workspaceId, workspaceId), eq(boardDocument.boardId, boardId)));
    const state = merge(row?.state ?? null);
    await tx
      .insert(boardDocument)
      .values({ boardId, workspaceId, state })
      .onConflictDoUpdate({ target: boardDocument.boardId, set: { state, updatedAt: new Date() } });
    await tx
      .update(board)
      .set({ updatedAt: new Date() })
      .where(and(eq(board.workspaceId, workspaceId), eq(board.id, boardId)));
    const snapshot = options.snapshot;
    if (snapshot) {
      const now = snapshot.now ?? new Date();
      const every = snapshot.everyMs ?? TECH_LIMITS.versionSnapshotIntervalMs;
      const last = await lastVersionAt(tx, workspaceId, boardId);
      const due = !last || now.getTime() - last.getTime() >= every;
      // Über dem Speicher-Kontingent keine automatische Version (der Stand selbst wird gespeichert)
      if (
        due &&
        (await workspaceStorageBytes(tx, workspaceId)) + state.byteLength <=
          TECH_LIMITS.workspaceStorageMaxBytes
      ) {
        await insertVersion(tx, {
          workspaceId,
          boardId,
          state,
          kind: "auto",
          shapeCount: snapshot.countShapes(state),
        });
      }
    }
    return true;
  });
}

export async function setBoardThumbnail(
  db: Database,
  workspaceId: string,
  boardId: string,
  thumbnailUrl: string,
): Promise<void> {
  // updatedAt nicht anfassen: Das Vorschaubild ist keine inhaltliche Änderung.
  await db
    .update(board)
    .set({ thumbnailUrl, updatedAt: sql`${board.updatedAt}` })
    .where(and(eq(board.workspaceId, workspaceId), eq(board.id, boardId)));
}
