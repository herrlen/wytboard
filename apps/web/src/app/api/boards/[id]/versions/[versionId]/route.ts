import { getVersionState } from "@wytboard/db";
import { limitsFor, uuidSchema } from "@wytboard/shared";
import { boardAccess, jsonError } from "@/lib/api-authz";
import { db } from "@/lib/db";

export const dynamic = "force-dynamic";

/** Stand einer Version als Yjs-Update (für Vorschau und Wiederherstellen im Browser). */
export async function GET(
  _request: Request,
  { params }: { params: Promise<{ id: string; versionId: string }> },
) {
  const { id, versionId } = await params;
  const access = await boardAccess(id);
  if (!access.ok) return access.response;
  if (!uuidSchema.safeParse(versionId).success) return jsonError(404, "not_found");
  if (limitsFor(access.workspace.plan).versionRetentionDays === 0)
    return jsonError(404, "not_found");
  const state = await getVersionState(db, access.workspace.id, access.board.id, versionId);
  if (!state) return jsonError(404, "not_found");
  return new Response(new Uint8Array(state), {
    headers: {
      "Content-Type": "application/octet-stream",
      "Cache-Control": "private, max-age=3600",
    },
  });
}
