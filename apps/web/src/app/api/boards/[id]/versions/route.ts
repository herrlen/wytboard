import { createVersion, getBoardDocument, listVersions, workspaceStorageBytes } from "@wytboard/db";
import { canEditWhileLocked, limitsFor, TECH_LIMITS } from "@wytboard/shared";
import * as Y from "yjs";
import { z } from "zod";
import { boardAccess, jsonError, readBody } from "@/lib/api-authz";
import { countShapes } from "@/lib/board-state";
import { db } from "@/lib/db";
import { allow } from "@/lib/rate-limit";

export const dynamic = "force-dynamic";

type Params = { params: Promise<{ id: string }> };
const NO_STORE = { "Cache-Control": "no-store" };

/** Versionen des Boards (nur Mitglieder; Gäste über Share-Link sehen keine Versionen). */
export async function GET(_request: Request, { params }: Params) {
  const access = await boardAccess((await params).id);
  if (!access.ok) return access.response;
  if (limitsFor(access.workspace.plan).versionRetentionDays === 0)
    return Response.json({ versions: [], canRestore: false }, { headers: NO_STORE });
  const rows = await listVersions(db, access.workspace.id, access.board.id);
  return Response.json(
    {
      versions: rows.map((v) => ({ ...v, createdAt: v.createdAt.toISOString() })),
      canRestore: canEditWhileLocked(access.boardRole, access.board.locked),
    },
    { headers: NO_STORE },
  );
}

const createSchema = z.object({
  kind: z.enum(["manual", "before_restore"]),
  label: z.string().trim().max(TECH_LIMITS.versionLabelMaxLength).optional(),
});

/**
 * Stand als Version sichern: manuell („Version speichern“) oder vor dem Wiederherstellen. Der
 * Browser schickt seinen Live-Stand mit (der Sync-Server speichert nur alle paar Sekunden); er
 * wird mit dem gespeicherten Stand zusammengeführt. Ab „Bearbeiten“; gesperrt nur der Owner.
 * Name und Art kommen als Query (`?kind=manual&label=…`), der Stand als Binärdaten.
 */
export async function POST(request: Request, { params }: Params) {
  const access = await boardAccess((await params).id);
  if (!access.ok) return access.response;
  if (!canEditWhileLocked(access.boardRole, access.board.locked))
    return jsonError(403, "forbidden");
  if (!allow(`version:${access.user.id}`, 30, 60_000)) return jsonError(429, "rate_limited");
  const url = new URL(request.url);
  const parsed = createSchema.safeParse({
    kind: url.searchParams.get("kind"),
    label: url.searchParams.get("label") ?? undefined,
  });
  if (!parsed.success) return jsonError(400, "invalid");
  const live = await readBody(request, TECH_LIMITS.boardDocumentMaxBytes);
  if (!live) return jsonError(413, "too_large");

  const stored = await getBoardDocument(db, access.workspace.id, access.board.id);
  const doc = new Y.Doc();
  try {
    if (stored) Y.applyUpdate(doc, stored);
    if (live.byteLength > 0) Y.applyUpdate(doc, live);
  } catch {
    doc.destroy();
    return jsonError(400, "invalid_update");
  }
  const state = Y.encodeStateAsUpdate(doc);
  doc.destroy();
  // Speicher-Kontingent des Workspaces (Bilder + Versionen): 507 = voll
  const used = await workspaceStorageBytes(db, access.workspace.id);
  if (used + state.byteLength > TECH_LIMITS.workspaceStorageMaxBytes)
    return jsonError(507, "storage_quota");
  const id = await createVersion(db, {
    workspaceId: access.workspace.id,
    boardId: access.board.id,
    state,
    kind: parsed.data.kind,
    label: parsed.data.label || null,
    createdBy: access.user.id,
    shapeCount: countShapes(state),
  });
  if (!id) return jsonError(403, "plan");
  return Response.json({ id }, { status: 201, headers: NO_STORE });
}
