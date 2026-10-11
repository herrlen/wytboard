import { and, asc, eq } from "drizzle-orm";
import type { Database } from "../client.js";
import { board, folder } from "../schema/index.js";

export async function listFolders(db: Database, workspaceId: string) {
  return db
    .select({ id: folder.id, name: folder.name })
    .from(folder)
    .where(eq(folder.workspaceId, workspaceId))
    .orderBy(asc(folder.name));
}

export async function createFolder(db: Database, workspaceId: string, name: string) {
  const [row] = await db.insert(folder).values({ workspaceId, name }).returning();
  return row!;
}

export async function renameFolder(
  db: Database,
  workspaceId: string,
  folderId: string,
  name: string,
) {
  await db
    .update(folder)
    .set({ name })
    .where(and(eq(folder.workspaceId, workspaceId), eq(folder.id, folderId)));
}

/** Löscht einen Ordner; seine Boards bleiben erhalten und landen wieder auf oberster Ebene. */
export async function deleteFolder(db: Database, workspaceId: string, folderId: string) {
  await db.transaction(async (tx) => {
    await tx
      .update(board)
      .set({ folderId: null })
      .where(and(eq(board.workspaceId, workspaceId), eq(board.folderId, folderId)));
    await tx
      .delete(folder)
      .where(and(eq(folder.workspaceId, workspaceId), eq(folder.id, folderId)));
  });
}
