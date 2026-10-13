import { shapeSchema } from "@wytboard/canvas";
import { isImageMime, TECH_LIMITS } from "@wytboard/shared";
import { z } from "zod";

/** Backup-Datei (Exportieren → JSON-Backup), doppelt geprüft wie alles von außen (Regel 2). */
const backupSchema = z.object({
  format: z.literal("wytboard"),
  version: z.literal(1),
  title: z.string().max(TECH_LIMITS.boardTitleMaxLength).optional(),
  shapes: z.array(shapeSchema).min(1).max(TECH_LIMITS.clipboardMaxShapes),
  assets: z.record(z.uuid(), z.string().startsWith("data:")).default({}),
});

export type BackupImport =
  | { ok: true; shapes: number; imagesFailed: number }
  | { ok: false; reason: "invalid" | "too_large" };

/** Data-URL → Datei (ohne fetch, damit keine CSP im Weg steht) */
export function dataUrlToFile(dataUrl: string, name: string): File | null {
  const match = /^data:([\w/+.-]+);base64,([A-Za-z0-9+/=]+)$/.exec(dataUrl);
  if (!match || !isImageMime(match[1]!)) return null;
  const binary = atob(match[2]!);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) bytes[i] = binary.charCodeAt(i);
  return new File([bytes], name, { type: match[1] });
}

export function parseBackup(text: string): z.infer<typeof backupSchema> | null {
  try {
    const parsed = backupSchema.safeParse(JSON.parse(text));
    return parsed.success ? parsed.data : null;
  } catch {
    return null;
  }
}
