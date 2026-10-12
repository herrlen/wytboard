import { getBoardDocument, listBoardAssets, type BoardContent } from "@wytboard/db";
import { copyDocument, emptyDocument } from "@/canvas/board-content";
import {
  assetRelativePath,
  readAsset,
  removeBoardAssets,
  thumbnailRelativePath,
  writeAsset,
} from "./assets";
import { db } from "./db";

/**
 * Inhalt eines Boards für ein neues Board (Vorlage speichern, Vorlage verwenden): Dateien werden
 * unter der neuen Board-ID kopiert, das Dokument bekommt die neuen Bild-IDs. Die Zeilen legt
 * `createBoard` in derselben Transaktion an wie das Board. Schlägt das fehl, räumt
 * `discardCopiedFiles` die Dateien wieder weg.
 */
export async function copyBoardContent(
  workspaceId: string,
  sourceId: string,
  targetId: string,
): Promise<BoardContent> {
  const [state, assets] = await Promise.all([
    getBoardDocument(db, workspaceId, sourceId),
    listBoardAssets(db, workspaceId, sourceId),
  ]);
  const ids = new Map<string, string>();
  const copied: NonNullable<BoardContent["assets"]>[number][] = [];
  for (const a of assets) {
    const bytes = await readAsset(a.path);
    const ext = a.path.split(".").pop() ?? "";
    if (!bytes || !/^[a-z0-9]+$/.test(ext)) continue;
    const id = crypto.randomUUID();
    const path = assetRelativePath(workspaceId, targetId, id, ext);
    await writeAsset(path, bytes);
    ids.set(a.id, id);
    copied.push({ id, path, mime: a.mime, size: a.size, uploadedBy: a.uploadedBy });
  }
  let thumbnailUrl: string | null = null;
  const thumbnail = await readAsset(thumbnailRelativePath(workspaceId, sourceId));
  if (thumbnail) {
    await writeAsset(thumbnailRelativePath(workspaceId, targetId), thumbnail);
    thumbnailUrl = `/api/boards/${targetId}/thumbnail?v=${Date.now()}`;
  }
  return {
    document: state ? copyDocument(state, ids) : emptyDocument(),
    assets: copied,
    thumbnailUrl,
  };
}

export async function discardCopiedFiles(workspaceId: string, boardId: string): Promise<void> {
  await removeBoardAssets(workspaceId, boardId).catch(() => {});
}
