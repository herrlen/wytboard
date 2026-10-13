import { createComment, LimitError, listBoardPeople, listComments } from "@wytboard/db";
import { createCommentSchema, parseMentions } from "@wytboard/shared";
import { jsonError, tooLarge } from "@/lib/api-authz";
import {
  allowComment,
  canComment,
  commentContext,
  mentionTargets,
  notifyMentions,
  toView,
} from "@/lib/comment-access";
import { t } from "@/i18n";
import { db } from "@/lib/db";

export const dynamic = "force-dynamic";

type Params = { params: Promise<{ id: string }> };
const NO_STORE = { "Cache-Control": "no-store" };

/** Alle Kommentare des Boards (für alle mit Zugang, auch Ansehen). */
export async function GET(request: Request, { params }: Params) {
  const ctx = await commentContext(request, (await params).id);
  if (ctx instanceof Response) return ctx;
  const rows = await listComments(db, ctx.workspaceId, ctx.boardId);
  // Für @-Erwähnungen: Namen der Mitglieder, nie E-Mail-Adressen – und nur für Mitglieder,
  // Gäste über Share-Link sehen keine Personenliste (DSGVO)
  const self = "userId" in ctx.actor ? ctx.actor.userId : null;
  const people =
    self && canComment(ctx)
      ? (await listBoardPeople(db, ctx.workspaceId, ctx.boardId))
          .filter((p) => p.userId !== self)
          .map((p) => ({ id: p.userId, name: p.name || t("board.memberFallback") }))
      : [];
  return Response.json(
    { comments: rows.map((row) => toView(ctx, row)), canComment: canComment(ctx), people },
    { headers: NO_STORE },
  );
}

/** Neuer Thread oder Antwort (ab „Kommentieren“). Erwähnte bekommen eine Mail. */
export async function POST(request: Request, { params }: Params) {
  const ctx = await commentContext(request, (await params).id);
  if (ctx instanceof Response) return ctx;
  if (!canComment(ctx)) return jsonError(403, "forbidden");
  if (tooLarge(request, 64 * 1024)) return jsonError(413, "too_large");
  if (!allowComment(ctx)) return jsonError(429, "rate_limited");
  const parsed = createCommentSchema.safeParse(await request.json().catch(() => null));
  if (!parsed.success) return jsonError(400, "invalid");
  const mentions = parseMentions(parsed.data.body);
  // Nur Mitglieder mit Zugang gelten als erwähnt (fremde IDs fallen still weg)
  const targets = await mentionTargets(ctx, mentions);
  let id: string | null;
  try {
    id = await createComment(db, {
      workspaceId: ctx.workspaceId,
      boardId: ctx.boardId,
      threadId: parsed.data.threadId ?? null,
      shapeId: parsed.data.shapeId ?? null,
      x: parsed.data.x,
      y: parsed.data.y,
      body: parsed.data.body,
      mentions: targets.map((p) => p.userId),
      actor: ctx.actor,
    });
  } catch (error) {
    if (error instanceof LimitError) return jsonError(409, "limit");
    throw error;
  }
  if (!id) return jsonError(404, "not_found");
  await notifyMentions(ctx, id, parsed.data.body, targets);
  return Response.json({ id }, { status: 201, headers: NO_STORE });
}
