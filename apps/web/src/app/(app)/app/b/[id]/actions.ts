"use server";

import { renameBoard } from "@wytboard/db";
import { boardTitleSchema, uuidSchema } from "@wytboard/shared";
import { boardAccess } from "@/lib/api-authz";
import { db } from "@/lib/db";

/** Titel direkt auf der Board-Seite ändern – ohne Weiterleitung, das Board bleibt offen. */
export async function renameBoardInlineAction(
  boardId: string,
  title: string,
): Promise<{ ok: true; title: string } | { ok: false }> {
  const parsed = boardTitleSchema.safeParse(title);
  if (!uuidSchema.safeParse(boardId).success || !parsed.success) return { ok: false };
  const access = await boardAccess(boardId);
  if (!access.ok || !access.canEdit) return { ok: false };
  await renameBoard(db, access.workspace.id, access.board.id, parsed.data);
  return { ok: true, title: parsed.data };
}
