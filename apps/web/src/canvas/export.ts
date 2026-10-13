import {
  buildPdf,
  exportBox,
  exportSize,
  imageIdsIn,
  pageSize,
  renderRaster,
  renderSvg,
  type Box,
  type Editor,
  type ImageProvider,
  type PdfPage,
  type Shape,
} from "@wytboard/canvas";
import { TECH_LIMITS } from "@wytboard/shared";
import { assetUrl, createImageProvider } from "./images";
import { readCanvasTheme } from "./theme";

/** Was exportiert wird: ganzes Board, die Auswahl oder ein Frame */
export type ExportScope = { kind: "board" } | { kind: "selection" } | { kind: "frame"; id: string };

export class ExportError extends Error {
  constructor(public readonly reason: "empty" | "too_large" | "failed") {
    super(reason);
  }
}

const IMAGE_WAIT_MS = 15_000;

/** Bilder laden, bevor gezeichnet wird – sonst stehen Platzhalter im Export. */
async function loadImages(provider: ImageProvider, ids: readonly string[]): Promise<void> {
  await Promise.all(
    [...new Set(ids)].map(
      (id) =>
        new Promise<void>((resolve) => {
          const timer = setTimeout(resolve, IMAGE_WAIT_MS);
          const done = () => (clearTimeout(timer), resolve());
          if (provider.get(id, done)) done();
        }),
    ),
  );
}

function boxFor(editor: Editor, scope: ExportScope): Box | null {
  const store = editor.board.store;
  if (scope.kind === "selection") {
    const ids = editor.board.getSelection();
    // Ausgewählte Frames bringen ihren Inhalt mit
    const withChildren = ids.flatMap((id) => [id, ...store.childrenOf(id).map((c) => c.id)]);
    return exportBox(store, withChildren);
  }
  if (scope.kind === "frame") return exportBox(store, [scope.id]);
  return exportBox(store);
}

/** Dateiname aus dem Board-Titel (ohne Sonderzeichen) */
export function fileName(title: string, ext: string): string {
  const base = title
    .normalize("NFKD")
    .replace(/[^\w\s-]/g, "")
    .trim()
    .replace(/\s+/g, "-")
    .slice(0, 60);
  return `${base || "wytboard"}.${ext}`;
}

export function download(data: Blob, name: string): void {
  const url = URL.createObjectURL(data);
  const a = document.createElement("a");
  a.href = url;
  a.download = name;
  document.body.append(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 10_000);
}

function toBlob(canvas: HTMLCanvasElement, type: string, quality?: number): Promise<Blob> {
  return new Promise((resolve, reject) =>
    canvas.toBlob((b) => (b ? resolve(b) : reject(new ExportError("failed"))), type, quality),
  );
}

async function raster(editor: Editor, box: Box, scale: number): Promise<HTMLCanvasElement> {
  if (!exportSize(box, scale)) throw new ExportError("too_large");
  const images = createImageProvider();
  await loadImages(images, imageIdsIn(editor.board.store, box));
  return renderRaster(
    document.createElement("canvas"),
    editor.board.store,
    readCanvasTheme(),
    box,
    scale,
    images,
  );
}

export async function exportPng(editor: Editor, scope: ExportScope, scale: number): Promise<Blob> {
  const box = boxFor(editor, scope);
  if (!box) throw new ExportError("empty");
  return toBlob(await raster(editor, box, scale), "image/png");
}

/** Bild als Data-URL (für SVG) – gleiche Herkunft, das Canvas bleibt also lesbar. */
function imageDataUrl(image: CanvasImageSource): string | null {
  if (!(image instanceof HTMLImageElement) || !image.naturalWidth) return null;
  const canvas = document.createElement("canvas");
  canvas.width = image.naturalWidth;
  canvas.height = image.naturalHeight;
  canvas.getContext("2d")?.drawImage(image, 0, 0);
  try {
    return canvas.toDataURL("image/png");
  } catch {
    return null;
  }
}

export async function exportSvg(editor: Editor, scope: ExportScope): Promise<Blob> {
  const box = boxFor(editor, scope);
  if (!box) throw new ExportError("empty");
  const images = createImageProvider();
  await loadImages(images, imageIdsIn(editor.board.store, box));
  const measure = document.createElement("canvas").getContext("2d");
  if (!measure) throw new ExportError("failed");
  const svg = renderSvg(editor.board.store, readCanvasTheme(), box, {
    measure,
    imageHref: imageDataUrl,
    images,
  });
  return new Blob([svg], { type: "image/svg+xml" });
}

/** PDF: jeder Frame (Reihenfolge der Frame-Liste) eine Seite; ohne Frames das ganze Board. */
export async function exportPdf(editor: Editor, title: string): Promise<Blob> {
  const frames = editor.frameEntries();
  const scopes: { box: Box | null; title: string }[] =
    frames.length > 0
      ? frames.map((f) => ({ box: exportBox(editor.board.store, [f.id]), title: f.name }))
      : [{ box: exportBox(editor.board.store), title }];
  if (scopes.every((s) => !s.box)) throw new ExportError("empty");
  if (scopes.length > TECH_LIMITS.pdfMaxPages) throw new ExportError("too_large");
  const pages: PdfPage[] = [];
  for (const { box, title: pageTitle } of scopes) {
    if (!box) continue;
    const w = box.maxX - box.minX;
    const h = box.maxY - box.minY;
    // Scharf, aber im Rahmen: höchstens 2× und höchstens exportMaxPixels / Seitenzahl
    const budget = TECH_LIMITS.exportMaxPixels / Math.max(1, scopes.length);
    const scale = Math.min(2, Math.sqrt(budget / (w * h)));
    const canvas = await raster(editor, box, scale);
    const jpeg = new Uint8Array(await (await toBlob(canvas, "image/jpeg", 0.9)).arrayBuffer());
    pages.push({
      ...pageSize(w, h),
      jpeg,
      pixelWidth: canvas.width,
      pixelHeight: canvas.height,
      title: pageTitle,
    });
  }
  return new Blob([buildPdf(pages, { title }) as Uint8Array<ArrayBuffer>], {
    type: "application/pdf",
  });
}

// ---- JSON-Backup ----------------------------------------------------------------------

export interface Backup {
  format: "wytboard";
  version: 1;
  title: string;
  exportedAt: string;
  shapes: Shape[];
  /** Bilder als Data-URL je Asset-ID */
  assets: Record<string, string>;
}

function blobToDataUrl(blob: Blob): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(reader.result as string);
    reader.onerror = () => reject(reader.error);
    reader.readAsDataURL(blob);
  });
}

/** Alle Formen plus eingebettete Bilder als JSON-Datei. */
export async function exportBackup(editor: Editor, title: string): Promise<Blob> {
  const shapes = [...editor.board.store.sorted()];
  if (shapes.length === 0) throw new ExportError("empty");
  const assets: Record<string, string> = {};
  let size = 0;
  for (const s of shapes) {
    if (s.type !== "image" || assets[s.assetId]) continue;
    try {
      const res = await fetch(assetUrl(s.assetId));
      if (!res.ok) continue;
      const blob = await res.blob();
      size += blob.size;
      if (size > TECH_LIMITS.backupMaxBytes) throw new ExportError("too_large");
      assets[s.assetId] = await blobToDataUrl(blob);
    } catch (error) {
      if (error instanceof ExportError) throw error;
    }
  }
  const backup: Backup = {
    format: "wytboard",
    version: 1,
    title,
    exportedAt: new Date().toISOString(),
    shapes,
    assets,
  };
  return new Blob([JSON.stringify(backup)], { type: "application/json" });
}
