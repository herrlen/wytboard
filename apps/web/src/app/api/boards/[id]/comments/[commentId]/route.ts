import { deleteComment, getComment, setCommentResolved, updateComment } from "@wytboard/db";
import { commentBodySchema, parseMentions, uuidSchema } from "@wytboard/shared";
import { z } from "zod";
import { jsonError, readJson, TOO_LARGE } from "@/lib/api-authz";
import {
  allowComment,
  canComment,
  commentContext,
  mentionTargets,
  notifyMentions,
} from "@/lib/comment-access";
import { db } from "@/lib/db";

export const dynamic = "force-dynamic";

type Params = { params: Promise<{ id: string; commentId: string }> };

const patchSchema = z.union([
  z.object({ body: commentBodySchema }),
  z.object({ resolved: z.boolean() }),
]);

/** Eigenen Kommentar bearbeiten oder einen Thread auflösen bzw. wieder öffnen. */
export async function PATCH(request: Request, { params }: Params) {
  const { id, commentId } = await params;
  const ctx = await commentContext(request, id);
  if (ctx instanceof Response) return ctx;
  if (!canComment(ctx)) return jsonError(403, "forbidden");
  if (!uuidSchema.safeParse(commentId).success) return jsonError(404, "not_found");
  if (!allowComment(ctx)) return jsonError(429, "rate_limited");
  const body = await readJson(request, 64 * 1024);
  if (body === TOO_LARGE) return jsonError(413, "too_large");
  const parsed = patchSchema.safeParse(body);
  if (!parsed.success) return jsonError(400, "invalid");

  if ("resolved" in parsed.data) {
    const by = "userId" in ctx.actor ? ctx.actor.userId : ctx.actor.guestId;
    const ok = await setCommentResolved(
      db,
      ctx.workspaceId,
      ctx.boardId,
      commentId,
      parsed.data.resolved ? by : null,
    );
    return ok ? new Response(null, { status: 204 }) : jsonError(404, "not_found");
  }

  const before = await getComment(db, ctx.workspaceId, ctx.boardId, commentId);
  if (!before) return jsonError(404, "not_found");
  const targets = await mentionTargets(ctx, parseMentions(parsed.data.body));
  const ok = await updateComment(
    db,
    ctx.workspaceId,
    ctx.boardId,
    commentId,
    ctx.actor,
    parsed.data.body,
    targets.map((p) => p.userId),
  );
  if (!ok) return jsonError(403, "forbidden");
  // Nur neu Erwähnte benachrichtigen
  const fresh = targets.filter((p) => !before.mentions.includes(p.userId));
  await notifyMentions(ctx, commentId, parsed.data.body, fresh);
  return new Response(null, { status: 204 });
}

/** Eigenen Kommentar löschen; der Board-Owner darf alle löschen. */
export async function DELETE(request: Request, { params }: Params) {
  const { id, commentId } = await params;
  const ctx = await commentContext(request, id);
  if (ctx instanceof Response) return ctx;
  if (!canComment(ctx)) return jsonError(403, "forbidden");
  if (!uuidSchema.safeParse(commentId).success) return jsonError(404, "not_found");
  const ok = await deleteComment(
    db,
    ctx.workspaceId,
    ctx.boardId,
    commentId,
    ctx.actor,
    ctx.role === "owner",
  );
  return ok ? new Response(null, { status: 204 }) : jsonError(403, "forbidden");
}
