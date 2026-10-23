import { and, count, desc, eq, ilike, isNotNull, isNull, lt, sql, type SQL } from "drizzle-orm";
import { isWithinLimit, PLAN_LIMITS, TECH_LIMITS, type Plan } from "@wytboard/shared";
import type { Database, Executor } from "../client.js";
import { asset, board, boardDocument, boardFavorite } from "../schema/index.js";
import { LimitError } from "./errors.js";

export interface BoardListItem {
  id: string;
  title: string;
  folderId: string | null;
  thumbnailUrl: string | null;
  updatedAt: Date;
  deletedAt: Date | null;
  favorite: boolean;
}

export interface BoardFilter {
  folderId?: string | null;
  search?: string;
  favoritesOnly?: boolean;
  trash?: boolean;
}

function escapeLike(value: string): string {
  return value.replace(/[\\%_]/g, (c) => `\\${c}`);
}

/** Boards eines Workspaces. `userId` bestimmt nur die Favoriten-Markierung. */
export async function listBoards(
  db: Database,
  workspaceId: string,
  userId: string,
  filter: BoardFilter = {},
): Promise<BoardListItem[]> {
  const conditions: SQL[] = [
    eq(board.workspaceId, workspaceId),
    eq(board.isTemplate, false),
    filter.trash ? isNotNull(board.deletedAt) : isNull(board.deletedAt),
  ];
  if (filter.folderId !== undefined) {
    conditions.push(
      filter.folderId === null ? isNull(board.folderId) : eq(board.folderId, filter.folderId),
    );
  }
  if (filter.search) conditions.push(ilike(board.title, `%${escapeLike(filter.search)}%`));
  if (filter.favoritesOnly) conditions.push(isNotNull(boardFavorite.boardId));

  return db
    .select({
      id: board.id,
      title: board.title,
      folderId: board.folderId,
      thumbnailUrl: board.thumbnailUrl,
      updatedAt: board.updatedAt,
      deletedAt: board.deletedAt,
      favorite: sql<boolean>`${boardFavorite.boardId} is not null`,
    })
    .from(board)
    .leftJoin(
      boardFavorite,
      and(eq(boardFavorite.boardId, board.id), eq(boardFavorite.userId, userId)),
    )
    .where(and(...conditions))
    .orderBy(desc(board.updatedAt));
}

export async function getBoard(db: Database, workspaceId: string, boardId: string) {
  const [row] = await db
    .select()
    .from(board)
    .where(and(eq(board.workspaceId, workspaceId), eq(board.id, boardId)))
    .limit(1);
  return row ?? null;
}

/** Board ohne Workspace-Kenntnis finden – nur, um danach die Mitgliedschaft zu prüfen. */
export async function findBoardWorkspace(db: Database, boardId: string): Promise<string | null> {
  const [row] = await db
    .select({ workspaceId: board.workspaceId })
    .from(board)
    .where(eq(board.id, boardId))
    .limit(1);
  return row?.workspaceId ?? null;
}

export async function countActiveBoards(db: Executor, workspaceId: string): Promise<number> {
  const [row] = await db
    .select({ n: count() })
    .from(board)
    .where(
      and(eq(board.workspaceId, workspaceId), isNull(board.deletedAt), eq(board.isTemplate, false)),
    );
  return row?.n ?? 0;
}

async function assertBoardLimit(db: Executor, workspaceId: string, plan: Plan) {
  const limit = PLAN_LIMITS[plan].editableBoards;
  if (!isWithinLimit(limit, await countActiveBoards(db, workspaceId))) {
    throw new LimitError("editableBoards");
  }
}

/** Startinhalt eines neuen Boards (Vorlage, Kopie): Yjs-Stand plus bereits kopierte Bilder. */
export interface BoardContent {
  document: Uint8Array;
  assets?: readonly {
    id: string;
    path: string;
    mime: string;
    size: number;
    uploadedBy: string | null;
  }[];
  thumbnailUrl?: string | null;
}

export async function createBoard(
  db: Database,
  input: {
    workspaceId: string;
    plan: Plan;
    title: string;
    folderId?: string | null;
    createdBy: string;
    /** Vorab vergebene ID – nötig, wenn Dateien schon unter dem Board-Pfad liegen */
    id?: string;
    /** Eigene Vorlage: zählt nicht zum Board-Limit, erscheint nicht im Dashboard */
    isTemplate?: boolean;
    content?: BoardContent;
  },
) {
  return db.transaction(async (tx) => {
    // Sperrt den Workspace-Eintrag, damit parallele Anfragen das Limit nicht überholen.
    await tx.execute(sql`select id from workspace where id = ${input.workspaceId} for update`);
    if (input.isTemplate) await assertTemplateLimit(tx, input.workspaceId);
    else await assertBoardLimit(tx, input.workspaceId, input.plan);
    const [row] = await tx
      .insert(board)
      .values({
        ...(input.id ? { id: input.id } : {}),
        workspaceId: input.workspaceId,
        title: input.title,
        folderId: input.isTemplate ? null : (input.folderId ?? null),
        createdBy: input.createdBy,
        isTemplate: input.isTemplate ?? false,
        thumbnailUrl: input.content?.thumbnailUrl ?? null,
      })
      .returning();
    const created = row!;
    const content = input.content;
    if (content) {
      // Board, Stand und Bilder entstehen gemeinsam – oder gar nicht
      await tx.insert(boardDocument).values({
        boardId: created.id,
        workspaceId: input.workspaceId,
        state: content.document,
      });
      if (content.assets?.length) {
        await tx.insert(asset).values(
          content.assets.map((a) => ({
            ...a,
            workspaceId: input.workspaceId,
            boardId: created.id,
          })),
        );
      }
    }
    return created;
  });
}

async function assertTemplateLimit(db: Executor, workspaceId: string) {
  const [row] = await db
    .select({ n: count() })
    .from(board)
    .where(
      and(eq(board.workspaceId, workspaceId), isNull(board.deletedAt), eq(board.isTemplate, true)),
    );
  if ((row?.n ?? 0) >= TECH_LIMITS.workspaceTemplatesMax) throw new LimitError("templates");
}

export interface TemplateListItem {
  id: string;
  title: string;
  thumbnailUrl: string | null;
  updatedAt: Date;
}

/** Eigene Vorlagen eines Workspaces (neueste zuerst). */
export async function listTemplates(
  db: Database,
  workspaceId: string,
): Promise<TemplateListItem[]> {
  return db
    .select({
      id: board.id,
      title: board.title,
      thumbnailUrl: board.thumbnailUrl,
      updatedAt: board.updatedAt,
    })
    .from(board)
    .where(
      and(eq(board.workspaceId, workspaceId), eq(board.isTemplate, true), isNull(board.deletedAt)),
    )
    .orderBy(desc(board.createdAt));
}

/** Löscht eine eigene Vorlage sofort (ohne Papierkorb). Nur Vorlagen, nie normale Boards. */
export async function deleteTemplate(
  db: Database,
  workspaceId: string,
  templateId: string,
): Promise<boolean> {
  const rows = await db
    .delete(board)
    .where(
      and(eq(board.workspaceId, workspaceId), eq(board.id, templateId), eq(board.isTemplate, true)),
    )
    .returning({ id: board.id });
  return rows.length > 0;
}

/** Bilder eines Boards (zum Kopieren in eine Vorlage bzw. aus einer Vorlage). */
export async function listBoardAssets(db: Database, workspaceId: string, boardId: string) {
  return db
    .select()
    .from(asset)
    .where(and(eq(asset.workspaceId, workspaceId), eq(asset.boardId, boardId)));
}

export async function renameBoard(
  db: Database,
  workspaceId: string,
  boardId: string,
  title: string,
) {
  await db
    .update(board)
    .set({ title })
    .where(and(eq(board.workspaceId, workspaceId), eq(board.id, boardId)));
}

/** Board sperren bzw. entsperren (Sync-Server, nur Owner – Prüfung dort). */
export async function setBoardLocked(
  db: Database,
  workspaceId: string,
  boardId: string,
  locked: boolean,
) {
  await db
    .update(board)
    .set({ locked })
    .where(and(eq(board.workspaceId, workspaceId), eq(board.id, boardId)));
}

export async function moveBoard(
  db: Database,
  workspaceId: string,
  boardId: string,
  folderId: string | null,
) {
  await db
    .update(board)
    .set({ folderId })
    .where(and(eq(board.workspaceId, workspaceId), eq(board.id, boardId)));
}

export async function trashBoard(db: Database, workspaceId: string, boardId: string) {
  await db
    .update(board)
    .set({ deletedAt: new Date() })
    .where(and(eq(board.workspaceId, workspaceId), eq(board.id, boardId), isNull(board.deletedAt)));
}

export async function restoreBoard(db: Database, workspaceId: string, plan: Plan, boardId: string) {
  await db.transaction(async (tx) => {
    await tx.execute(sql`select id from workspace where id = ${workspaceId} for update`);
    await assertBoardLimit(tx, workspaceId, plan);
    await tx
      .update(board)
      .set({ deletedAt: null })
      .where(and(eq(board.workspaceId, workspaceId), eq(board.id, boardId)));
  });
}

/**
 * Löscht ein Board aus dem Papierkorb endgültig. Liefert true nur, wenn wirklich eine Zeile
 * gelöscht wurde – erst dann dürfen Aufrufer die Dateien des Boards entfernen (aktive Boards und
 * Vorlagen bleiben samt Bildern unberührt).
 */
export async function deleteBoardForever(
  db: Database,
  workspaceId: string,
  boardId: string,
): Promise<boolean> {
  const rows = await db
    .delete(board)
    .where(
      and(
        eq(board.workspaceId, workspaceId),
        eq(board.id, boardId),
        isNotNull(board.deletedAt),
        eq(board.isTemplate, false),
      ),
    )
    .returning({ id: board.id });
  return rows.length > 0;
}

/** Schlüssel der Postgres-Advisory-Sperre fürs Aufräumen des Papierkorbs (frei gewählt, fest). */
export const PURGE_TRASH_LOCK = 717_301;

export interface PurgedBoard {
  workspaceId: string;
  boardId: string;
}

/**
 * Endgültiges Löschen nach Ablauf der Papierkorb-Frist: alle Boards, die vor `olderThan` in den
 * Papierkorb gelegt wurden – über alle Workspaces, denn die Frist gilt für jeden gleich (die
 * Abfrage ist bewusst ohne workspaceId, das Ergebnis nennt sie je Board). Vorlagen nie.
 *
 * Mehrfaches gleichzeitiges Laufen ist harmlos: Eine transaktionale Advisory-Sperre lässt nur
 * einen Lauf löschen, ein zweiter gibt sofort eine leere Liste zurück; und ein späterer Lauf
 * findet die gelöschten Zeilen schlicht nicht mehr. Die Liste brauchen Aufrufer, um danach die
 * Dateien der Boards zu entfernen (wie bei deleteBoardForever erst nach dem Löschen der Zeile).
 */
export async function purgeTrash(db: Database, olderThan: Date): Promise<PurgedBoard[]> {
  return db.transaction(async (tx) => {
    const [lock] = await tx.execute<{ locked: boolean }>(
      sql`select pg_try_advisory_xact_lock(${PURGE_TRASH_LOCK}) as locked`,
    );
    if (!lock?.locked) return [];
    return tx
      .delete(board)
      .where(
        and(
          isNotNull(board.deletedAt),
          lt(board.deletedAt, olderThan),
          eq(board.isTemplate, false),
        ),
      )
      .returning({ workspaceId: board.workspaceId, boardId: board.id });
  });
}

export async function setFavorite(
  db: Database,
  workspaceId: string,
  userId: string,
  boardId: string,
  favorite: boolean,
) {
  if (favorite) {
    await db.insert(boardFavorite).values({ workspaceId, userId, boardId }).onConflictDoNothing();
  } else {
    await db
      .delete(boardFavorite)
      .where(
        and(
          eq(boardFavorite.workspaceId, workspaceId),
          eq(boardFavorite.userId, userId),
          eq(boardFavorite.boardId, boardId),
        ),
      );
  }
}
