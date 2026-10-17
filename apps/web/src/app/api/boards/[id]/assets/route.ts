import { createAsset, workspaceStorageBytes } from "@wytboard/db";
import { TECH_LIMITS, canEditWhileLocked } from "@wytboard/shared";
import { boardAccess, jsonError, readBody } from "@/lib/api-authz";
import { assetRelativePath, extensionFor, sniffImage, writeAsset } from "@/lib/assets";
import { db } from "@/lib/db";
import { allow } from "@/lib/rate-limit";

export const dynamic = "force-dynamic";

/** Multipart-Overhead über der eigentlichen Datei */
const FORM_OVERHEAD = 64 * 1024;

/** Bild hochladen. Typ wird an den Bytes erkannt, nicht am Dateinamen; kein SVG. */
export async function POST(request: Request, { params }: { params: Promise<{ id: string }> }) {
  const access = await boardAccess((await params).id);
  if (!access.ok) return access.response;
  // Gesperrtes Board: nur noch der Owner ändert (wie im Sync-Server)
  if (!canEditWhileLocked(access.boardRole, access.board.locked))
    return jsonError(403, "forbidden");
  if (!allow(`asset:${access.user.id}`, TECH_LIMITS.assetUploadsPerMinute, 60_000))
    return jsonError(429, "rate_limited");
  // Auch ohne Content-Length (Chunked) nie mehr als Datei + Formular-Overhead lesen
  const body = await readBody(request, TECH_LIMITS.assetMaxBytes + FORM_OVERHEAD);
  if (!body) return jsonError(413, "too_large");

  let file: FormDataEntryValue | null;
  try {
    const form = await new Response(body as Uint8Array<ArrayBuffer>, {
      headers: { "content-type": request.headers.get("content-type") ?? "" },
    }).formData();
    file = form.get("file");
  } catch {
    return jsonError(400, "invalid_form");
  }
  if (!(file instanceof File)) return jsonError(400, "missing_file");
  if (file.size > TECH_LIMITS.assetMaxBytes) return jsonError(413, "too_large");
  // Speicher-Kontingent des Workspaces (Bilder + Versionen): 507 = voll
  const used = await workspaceStorageBytes(db, access.workspace.id);
  if (used + file.size > TECH_LIMITS.workspaceStorageMaxBytes)
    return jsonError(507, "storage_quota");
  const bytes = new Uint8Array(await file.arrayBuffer());
  const mime = sniffImage(bytes);
  if (!mime) return jsonError(415, "unsupported_type");

  const id = crypto.randomUUID();
  const path = assetRelativePath(access.workspace.id, access.board.id, id, extensionFor(mime));
  await writeAsset(path, bytes);
  await createAsset(db, {
    id,
    workspaceId: access.workspace.id,
    boardId: access.board.id,
    path,
    mime,
    size: bytes.byteLength,
    uploadedBy: access.user.id,
  });
  return Response.json({ id, url: `/api/assets/${id}` }, { status: 201 });
}
