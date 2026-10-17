import type { ImageProvider } from "@wytboard/canvas";
import { TECH_LIMITS } from "@wytboard/shared";
import type { Translate } from "@/i18n";

export const assetUrl = (id: string) => `/api/assets/${id}`;

/**
 * Lädt Bilder für die Engine (die selbst nichts lädt, ADR-001). Jedes Bild einmal; wer vor dem
 * Laden fragt, wird benachrichtigt, sobald es da ist.
 */
export function createImageProvider(): ImageProvider {
  const cache = new Map<
    string,
    { img: HTMLImageElement; ready: boolean; waiting: Set<() => void> }
  >();
  return {
    get(assetId, onLoad) {
      let entry = cache.get(assetId);
      if (!entry) {
        const img = new Image();
        const created = { img, ready: false, waiting: new Set<() => void>() };
        img.decoding = "async";
        img.onload = () => {
          created.ready = true;
          for (const fn of created.waiting) fn();
          created.waiting.clear();
        };
        img.src = assetUrl(assetId);
        cache.set(assetId, (entry = created));
      }
      if (entry.ready) return entry.img;
      entry.waiting.add(onLoad);
      return null;
    },
  };
}

export class UploadError extends Error {}

/** Natürliche Größe eines Bilds (vor dem Upload, für die Form auf dem Board). */
async function imageSize(file: Blob): Promise<{ width: number; height: number }> {
  const bitmap = await createImageBitmap(file);
  const size = { width: bitmap.width, height: bitmap.height };
  bitmap.close();
  return size;
}

/** Lädt ein Bild hoch. Fehlermeldungen sind fertig übersetzt. */
export async function uploadImage(
  boardId: string,
  file: File,
  t: Translate,
): Promise<{ id: string; width: number; height: number }> {
  const mb = Math.round(TECH_LIMITS.assetMaxBytes / 1024 / 1024);
  if (file.size > TECH_LIMITS.assetMaxBytes)
    throw new UploadError(t("board.upload.tooLarge", { mb }));
  let size: { width: number; height: number };
  try {
    size = await imageSize(file);
  } catch {
    throw new UploadError(t("board.upload.unsupported"));
  }
  const form = new FormData();
  form.append("file", file);
  const res = await fetch(`/api/boards/${boardId}/assets`, { method: "POST", body: form });
  if (res.status === 413) throw new UploadError(t("board.upload.tooLarge", { mb }));
  if (res.status === 415) throw new UploadError(t("board.upload.unsupported"));
  if (res.status === 507)
    throw new UploadError(
      t("board.upload.quota", { gb: Math.round(TECH_LIMITS.workspaceStorageMaxBytes / 1024 ** 3) }),
    );
  if (!res.ok) throw new UploadError(t("board.upload.failed"));
  const { id } = (await res.json()) as { id: string };
  return { id, ...size };
}

/** Bilddateien aus Zwischenablage oder Drag & Drop. */
export function imageFiles(list: DataTransfer | null | undefined): File[] {
  return [...(list?.files ?? [])].filter((f) => f.type.startsWith("image/"));
}
