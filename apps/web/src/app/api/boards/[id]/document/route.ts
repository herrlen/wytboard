import { getBoardDocument, saveBoardDocument } from "@wytboard/db";
import { TECH_LIMITS, canEditWhileLocked } from "@wytboard/shared";
import * as Y from "yjs";
import { boardAccess, jsonError, shareAccess, tooLarge } from "@/lib/api-authz";
import { countShapes } from "@/lib/board-state";
import { db } from "@/lib/db";

export const dynamic = "force-dynamic";

type Params = { params: Promise<{ id: string }> };

/** Gespeicherter Board-Stand als Yjs-Update (leer bei neuen Boards). */
export async function GET(_request: Request, { params }: Params) {
  const { id } = await params;
  const access = await boardAccess(id);
  let ref = access.ok ? { workspaceId: access.workspace.id, boardId: access.board.id } : null;
  if (!access.ok) {
    // Gäste über Share-Link dürfen den Stand lesen (Schreiben nur über den Sync-Server)
    const share = await shareAccess(id);
    if (!share) return access.response;
    ref = { workspaceId: share.link.workspaceId, boardId: share.board.id };
  }
  const state = await getBoardDocument(db, ref!.workspaceId, ref!.boardId);
  return new Response(state ? new Uint8Array(state) : new Uint8Array(), {
    headers: { "Content-Type": "application/octet-stream", "Cache-Control": "no-store" },
  });
}

class InvalidUpdate extends Error {}
class DocumentTooLarge extends Error {}

/**
 * Speichert Änderungen: Der Client schickt nur, was seit dem letzten Speichern dazukam; der Server
 * führt es mit dem gespeicherten Stand zusammen (CRDT). So gehen auch bei zwei offenen Tabs
 * keine Änderungen verloren.
 */
export async function PUT(request: Request, { params }: Params) {
  const access = await boardAccess((await params).id);
  if (!access.ok) return access.response;
  // Gesperrtes Board: nur noch der Owner ändert (wie im Sync-Server)
  if (!canEditWhileLocked(access.boardRole, access.board.locked))
    return jsonError(403, "forbidden");
  if (tooLarge(request, TECH_LIMITS.boardUpdateMaxBytes)) return jsonError(413, "too_large");
  const update = new Uint8Array(await request.arrayBuffer());
  if (update.byteLength > TECH_LIMITS.boardUpdateMaxBytes) return jsonError(413, "too_large");
  if (update.byteLength === 0) return new Response(null, { status: 204 });

  try {
    const saved = await saveBoardDocument(
      db,
      access.workspace.id,
      access.board.id,
      (current) => {
        const doc = new Y.Doc();
        try {
          if (current) Y.applyUpdate(doc, current);
          Y.applyUpdate(doc, update);
        } catch {
          throw new InvalidUpdate();
        }
        const state = Y.encodeStateAsUpdate(doc);
        doc.destroy();
        if (state.byteLength > TECH_LIMITS.boardDocumentMaxBytes) throw new DocumentTooLarge();
        return state;
      },
      { snapshot: { countShapes } },
    );
    if (!saved) return jsonError(404, "not_found");
  } catch (error) {
    if (error instanceof InvalidUpdate) return jsonError(400, "invalid_update");
    if (error instanceof DocumentTooLarge) return jsonError(413, "document_too_large");
    throw error;
  }
  return new Response(null, { status: 204 });
}
