import { findAssetWorkspace, getAsset } from "@wytboard/db";
import { uuidSchema } from "@wytboard/shared";
import { cookies } from "next/headers";
import { jsonError, SHARE_COOKIE, shareLinkFor, workspaceAccess } from "@/lib/api-authz";
import { imageResponse, readAsset } from "@/lib/assets";
import { db } from "@/lib/db";

export const dynamic = "force-dynamic";

/** Bild ausliefern – nur für Mitglieder des Workspaces. Die ID ändert sich nie: lange cachen. */
export async function GET(_request: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  if (!uuidSchema.safeParse(id).success) return jsonError(404, "not_found");
  const workspaceId = await findAssetWorkspace(db, id);
  const access = await workspaceAccess(workspaceId);
  let asset = access.ok ? await getAsset(db, access.workspace.id, id) : null;
  if (!access.ok) {
    // Gäste über Share-Link: nur Bilder genau dieses Boards
    const share = await shareLinkFor((await cookies()).get(SHARE_COOKIE)?.value);
    if (!share || share.link.workspaceId !== workspaceId) return access.response;
    asset = await getAsset(db, share.link.workspaceId, id);
    if (asset && asset.boardId !== share.link.boardId) asset = null;
  }
  const bytes = asset ? await readAsset(asset.path) : null;
  if (!asset || !bytes) return jsonError(404, "not_found");
  return imageResponse(bytes, asset.mime, "private, max-age=31536000, immutable");
}
