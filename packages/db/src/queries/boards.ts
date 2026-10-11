import { and, count, desc, eq, ilike, isNotNull, isNull, lt, sql, type SQL } from "drizzle-orm";
import { isWithinLimit, PLAN_LIMITS, type Plan } from "@wytboard/shared";
import type { Database, Executor } from "../client.js";
import { board, boardFavorite } from "../schema/index.js";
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

export async function createBoard(
  db: Database,
  input: {
    workspaceId: string;
    plan: Plan;
    title: string;
    folderId?: string | null;
    createdBy: string;
  },
) {
  return db.transaction(async (tx) => {
    // Sperrt den Workspace-Eintrag, damit parallele Anfragen das Limit nicht überholen.
    await tx.execute(sql`select id from workspace where id = ${input.workspaceId} for update`);
    await assertBoardLimit(tx, input.workspaceId, input.plan);
    const [row] = await tx
      .insert(board)
      .values({
        workspaceId: input.workspaceId,
        title: input.title,
        folderId: input.folderId ?? null,
        createdBy: input.createdBy,
      })
      .returning();
    return row!;
  });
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

export async function deleteBoardForever(db: Database, workspaceId: string, boardId: string) {
  await db
    .delete(board)
    .where(
      and(eq(board.workspaceId, workspaceId), eq(board.id, boardId), isNotNull(board.deletedAt)),
    );
}

/** Endgültiges Löschen nach Ablauf der Papierkorb-Frist (für einen späteren Cronjob). */
export async function purgeTrash(db: Database, olderThan: Date): Promise<number> {
  const rows = await db
    .delete(board)
    .where(and(isNotNull(board.deletedAt), lt(board.deletedAt, olderThan)))
    .returning({ id: board.id });
  return rows.length;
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
