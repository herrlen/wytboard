import { findAssetWorkspace, getAsset } from "@wytboard/db";
import { uuidSchema } from "@wytboard/shared";
import { jsonError, workspaceAccess } from "@/lib/api-authz";
import { imageResponse, readAsset } from "@/lib/assets";
import { db } from "@/lib/db";

export const dynamic = "force-dynamic";

/** Bild ausliefern – nur für Mitglieder des Workspaces. Die ID ändert sich nie: lange cachen. */
export async function GET(_request: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  if (!uuidSchema.safeParse(id).success) return jsonError(404, "not_found");
  const access = await workspaceAccess(await findAssetWorkspace(db, id));
  if (!access.ok) return access.response;
  const asset = await getAsset(db, access.workspace.id, id);
  const bytes = asset ? await readAsset(asset.path) : null;
  if (!asset || !bytes) return jsonError(404, "not_found");
  return imageResponse(bytes, asset.mime, "private, max-age=31536000, immutable");
}
