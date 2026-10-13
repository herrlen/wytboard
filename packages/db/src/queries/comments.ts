import { and, asc, count, eq, isNull } from "drizzle-orm";
import { TECH_LIMITS } from "@wytboard/shared";
import type { Database } from "../client.js";
import { comment, user } from "../schema/index.js";
import { LimitError } from "./errors.js";

/** Wer schreibt: Mitglied (Nutzer-ID) oder Gast über Share-Link (`guest:<id>` + Name). */
export type CommentActor = { userId: string } | { guestId: string; guestName: string };

export interface NewComment {
  workspaceId: string;
  boardId: string;
  threadId?: string | null;
  shapeId?: string | null;
  x: number;
  y: number;
  body: string;
  mentions: string[];
  actor: CommentActor;
}

const scope = (workspaceId: string, boardId: string) =>
  and(eq(comment.workspaceId, workspaceId), eq(comment.boardId, boardId));

/** Alle Kommentare eines Boards (älteste zuerst), mit Namen der Mitglieder. */
export async function listComments(db: Database, workspaceId: string, boardId: string) {
  return db
    .select({
      id: comment.id,
      threadId: comment.threadId,
      shapeId: comment.shapeId,
      x: comment.x,
      y: comment.y,
      body: comment.body,
      authorId: comment.authorId,
      authorName: user.name,
      guestId: comment.guestId,
      guestName: comment.guestName,
      mentions: comment.mentions,
      resolvedAt: comment.resolvedAt,
      createdAt: comment.createdAt,
      editedAt: comment.editedAt,
    })
    .from(comment)
    .leftJoin(user, eq(user.id, comment.authorId))
    .where(scope(workspaceId, boardId))
    .orderBy(asc(comment.createdAt));
}
export type CommentRow = Awaited<ReturnType<typeof listComments>>[number];

export async function getComment(db: Database, workspaceId: string, boardId: string, id: string) {
  const [row] = await db
    .select()
    .from(comment)
    .where(and(scope(workspaceId, boardId), eq(comment.id, id)))
    .limit(1);
  return row ?? null;
}

/**
 * Kommentar anlegen. Antworten nur auf einen Thread-Beginn desselben Boards; höchstens
 * `commentsPerBoard` je Board (LimitError).
 */
export async function createComment(db: Database, input: NewComment): Promise<string | null> {
  return db.transaction(async (tx) => {
    const [{ n } = { n: 0 }] = await tx
      .select({ n: count() })
      .from(comment)
      .where(scope(input.workspaceId, input.boardId));
    if (n >= TECH_LIMITS.commentsPerBoard) throw new LimitError("comments");
    if (input.threadId) {
      const [root] = await tx
        .select({ id: comment.id })
        .from(comment)
        .where(
          and(
            scope(input.workspaceId, input.boardId),
            eq(comment.id, input.threadId),
            isNull(comment.threadId),
          ),
        );
      if (!root) return null;
    }
    const author =
      "userId" in input.actor
        ? { authorId: input.actor.userId }
        : { guestId: input.actor.guestId, guestName: input.actor.guestName };
    const [row] = await tx
      .insert(comment)
      .values({
        workspaceId: input.workspaceId,
        boardId: input.boardId,
        threadId: input.threadId ?? null,
        shapeId: input.threadId ? null : (input.shapeId ?? null),
        x: input.x,
        y: input.y,
        body: input.body,
        mentions: input.mentions,
        ...author,
      })
      .returning({ id: comment.id });
    return row?.id ?? null;
  });
}

const ownedBy = (actor: CommentActor) =>
  "userId" in actor ? eq(comment.authorId, actor.userId) : eq(comment.guestId, actor.guestId);

/** Eigenen Kommentar ändern. Liefert false, wenn er nicht existiert oder nicht von `actor` ist. */
export async function updateComment(
  db: Database,
  workspaceId: string,
  boardId: string,
  id: string,
  actor: CommentActor,
  body: string,
  mentions: string[],
): Promise<boolean> {
  const rows = await db
    .update(comment)
    .set({ body, mentions, editedAt: new Date() })
    .where(and(scope(workspaceId, boardId), eq(comment.id, id), ownedBy(actor)))
    .returning({ id: comment.id });
  return rows.length > 0;
}

/**
 * Kommentar löschen (Antworten eines Threads fallen mit weg). `any` = Board-Owner darf auch
 * fremde löschen; sonst nur eigene.
 */
export async function deleteComment(
  db: Database,
  workspaceId: string,
  boardId: string,
  id: string,
  actor: CommentActor,
  any: boolean,
): Promise<boolean> {
  const rows = await db
    .delete(comment)
    .where(and(scope(workspaceId, boardId), eq(comment.id, id), any ? undefined : ownedBy(actor)))
    .returning({ id: comment.id });
  return rows.length > 0;
}

/** Thread auflösen bzw. wieder öffnen (nur Thread-Beginn). */
export async function setCommentResolved(
  db: Database,
  workspaceId: string,
  boardId: string,
  id: string,
  resolvedBy: string | null,
): Promise<boolean> {
  const rows = await db
    .update(comment)
    .set({ resolvedAt: resolvedBy ? new Date() : null, resolvedBy })
    .where(and(scope(workspaceId, boardId), eq(comment.id, id), isNull(comment.threadId)))
    .returning({ id: comment.id });
  return rows.length > 0;
}
