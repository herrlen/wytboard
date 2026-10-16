import type { Editor, Shape } from "@wytboard/canvas";
import { TECH_LIMITS } from "@wytboard/shared";
import { dataUrlToFile, parseBackup, type BackupImport } from "./backup-format";
import type { Translate } from "@/i18n";
import { uploadImage } from "./images";

/**
 * Backup zusätzlich auf dieses Board einfügen: Bilder neu hochladen, Formen mit neuen IDs
 * mittig einfügen (ein Undo-Schritt). Bilder, die nicht hochgeladen werden können, fallen weg.
 */
export async function importBackup(
  editor: Editor,
  boardId: string,
  file: File,
  t: Translate,
): Promise<BackupImport> {
  if (file.size > TECH_LIMITS.backupMaxBytes) return { ok: false, reason: "too_large" };
  const backup = parseBackup(await file.text());
  if (!backup) return { ok: false, reason: "invalid" };

  const assetMap = new Map<string, string>();
  let imagesFailed = 0;
  for (const [oldId, dataUrl] of Object.entries(backup.assets)) {
    if (!backup.shapes.some((s) => s.type === "image" && s.assetId === oldId)) continue;
    const upload = dataUrlToFile(dataUrl, oldId);
    try {
      if (!upload) throw new Error("kein Bild");
      assetMap.set(oldId, (await uploadImage(boardId, upload, t)).id);
    } catch {
      imagesFailed++;
    }
  }
  const shapes: Shape[] = [];
  for (const s of backup.shapes) {
    if (s.type !== "image") shapes.push(s);
    else if (assetMap.has(s.assetId)) shapes.push({ ...s, assetId: assetMap.get(s.assetId)! });
    else if (!backup.assets[s.assetId]) imagesFailed++;
  }
  // insertShapes liefert nur die obersten IDs (Frame-Inhalte kommen mit) – gezählt wird alles
  const ids = editor.insertShapes(shapes);
  return { ok: true, shapes: ids.length > 0 ? shapes.length : 0, imagesFailed };
}
