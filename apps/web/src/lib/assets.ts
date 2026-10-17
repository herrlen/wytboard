import { mkdir, readFile, rm, writeFile } from "node:fs/promises";
import path from "node:path";
import { IMAGE_TYPES, uuidSchema, type ImageMime } from "@wytboard/shared";
import { env } from "./env";

/**
 * Bildtyp aus den ersten Bytes („Magic Bytes“) – nie aus Dateiname oder Content-Type des Clients.
 * Nur die erlaubten Typen aus limits.ts; alles andere (auch SVG) ist null.
 */
export function sniffImage(bytes: Uint8Array): ImageMime | null {
  const b = (i: number) => bytes[i] ?? -1;
  const ascii = (from: number, text: string) =>
    [...text].every((ch, i) => b(from + i) === ch.charCodeAt(0));
  if ([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a].every((v, i) => b(i) === v))
    return "image/png";
  if (b(0) === 0xff && b(1) === 0xd8 && b(2) === 0xff) return "image/jpeg";
  if (ascii(0, "GIF87a") || ascii(0, "GIF89a")) return "image/gif";
  if (ascii(0, "RIFF") && ascii(8, "WEBP")) return "image/webp";
  return null;
}

export function extensionFor(mime: ImageMime): string {
  return IMAGE_TYPES[mime];
}

/** Relativer Ablagepfad. Nur UUIDs und feste Endungen – kein Platz für ../ oder fremde Zeichen. */
export function assetRelativePath(
  workspaceId: string,
  boardId: string,
  name: string,
  ext: string,
): string {
  for (const id of [workspaceId, boardId]) {
    if (!uuidSchema.safeParse(id).success) throw new Error("Ungültige ID im Asset-Pfad");
  }
  if (!/^[a-z0-9-]+$/.test(name) || !/^[a-z0-9]+$/.test(ext)) {
    throw new Error("Ungültiger Dateiname im Asset-Pfad");
  }
  return `${workspaceId}/${boardId}/${name}.${ext}`;
}

/** Absoluter Pfad unterhalb von ASSETS_DIR; alles andere wird abgewiesen. */
export function resolveAssetPath(relative: string, root = env.ASSETS_DIR): string {
  const base = path.resolve(root);
  const full = path.resolve(base, relative);
  if (!full.startsWith(base + path.sep)) throw new Error("Asset-Pfad außerhalb von ASSETS_DIR");
  return full;
}

export async function writeAsset(relative: string, bytes: Uint8Array): Promise<void> {
  const full = resolveAssetPath(relative);
  await mkdir(path.dirname(full), { recursive: true });
  await writeFile(full, bytes);
}

export async function readAsset(relative: string): Promise<Buffer | null> {
  try {
    return await readFile(resolveAssetPath(relative));
  } catch {
    return null;
  }
}

/** Alle Dateien eines Boards löschen (endgültiges Löschen aus dem Papierkorb). */
export async function removeBoardAssets(workspaceId: string, boardId: string): Promise<void> {
  const dir = path.dirname(resolveAssetPath(assetRelativePath(workspaceId, boardId, "x", "x")));
  await rm(dir, { recursive: true, force: true });
}

/** Alle Dateien eines Workspaces löschen (Betreiber löscht den Workspace, ADR-003). */
export async function removeWorkspaceAssets(
  workspaceId: string,
  root = env.ASSETS_DIR,
): Promise<void> {
  if (!uuidSchema.safeParse(workspaceId).success) throw new Error("Ungültige ID im Asset-Pfad");
  await rm(resolveAssetPath(workspaceId, root), { recursive: true, force: true });
}

export function thumbnailRelativePath(workspaceId: string, boardId: string): string {
  return assetRelativePath(workspaceId, boardId, "thumbnail", "img");
}

/** Antwort für gespeicherte Bilder: kein Sniffing, nur anzeigen, privat cachen. */
export function imageResponse(bytes: Buffer, mime: string, cache: string): Response {
  return new Response(new Uint8Array(bytes), {
    headers: {
      "Content-Type": mime,
      "Content-Length": String(bytes.byteLength),
      "Content-Disposition": "inline",
      "X-Content-Type-Options": "nosniff",
      "Content-Security-Policy": "default-src 'none'; sandbox",
      "Cache-Control": cache,
    },
  });
}
