import { setBoardThumbnail } from "@wytboard/db";
import { TECH_LIMITS } from "@wytboard/shared";
import { boardAccess, jsonError, tooLarge } from "@/lib/api-authz";
import {
  imageResponse,
  readAsset,
  sniffImage,
  thumbnailRelativePath,
  writeAsset,
} from "@/lib/assets";
import { db } from "@/lib/db";

export const dynamic = "force-dynamic";

type Params = { params: Promise<{ id: string }> };

/** Vorschaubild fürs Dashboard. Die URL trägt eine Version (?v=…), daher lange cachebar. */
export async function GET(_request: Request, { params }: Params) {
  // Auch für eigene Vorlagen (Vorlagen-Picker)
  const access = await boardAccess((await params).id, { allowTemplate: true });
  if (!access.ok) return access.response;
  const bytes = await readAsset(thumbnailRelativePath(access.workspace.id, access.board.id));
  const mime = bytes ? sniffImage(bytes) : null;
  if (!bytes || !mime) return jsonError(404, "not_found");
  return imageResponse(bytes, mime, "private, max-age=31536000, immutable");
}

export async function PUT(request: Request, { params }: Params) {
  const access = await boardAccess((await params).id);
  if (!access.ok) return access.response;
  if (!access.canEdit) return jsonError(403, "forbidden");
  if (tooLarge(request, TECH_LIMITS.thumbnailMaxBytes)) return jsonError(413, "too_large");
  const bytes = new Uint8Array(await request.arrayBuffer());
  if (bytes.byteLength > TECH_LIMITS.thumbnailMaxBytes) return jsonError(413, "too_large");
  const mime = sniffImage(bytes);
  if (mime !== "image/webp" && mime !== "image/png") return jsonError(415, "unsupported_type");
  await writeAsset(thumbnailRelativePath(access.workspace.id, access.board.id), bytes);
  const url = `/api/boards/${access.board.id}/thumbnail?v=${Date.now()}`;
  await setBoardThumbnail(db, access.workspace.id, access.board.id, url);
  return Response.json({ url });
}
