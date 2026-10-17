import { listBoardPeople, type CommentActor, type CommentRow } from "@wytboard/db";
import {
  effectiveBoardRole,
  hasBoardRole,
  mentionText,
  TECH_LIMITS,
  type BoardRole,
  type CommentView,
} from "@wytboard/shared";
import { z } from "zod";
import { translator, type Locale, type Translate } from "@/i18n";
import { getRequestLocale } from "@/i18n/server";
import { boardAccess, guestIdFromCookie, shareAccess } from "./api-authz";
import { db } from "./db";
import { env } from "./env";
import { buttonMail, sendMail } from "./mail";
import { allow } from "./rate-limit";

/** Anzeigename eines Gasts (die Kennung kommt signiert aus dem Cookie, siehe guest-id.ts) */
const guestNameSchema = z.string().trim().min(1).max(40);

export interface CommentContext {
  workspaceId: string;
  boardId: string;
  boardTitle: string;
  role: BoardRole;
  actor: CommentActor;
  /** Anzeigename der handelnden Person */
  name: string;
  /** Sprache der handelnden Person (auch für Erwähnungs-Mails) */
  locale: Locale;
  t: Translate;
}

/**
 * Wer darf hier kommentieren? Mitglieder über die Sitzung, Gäste über das Share-Cookie plus die
 * vom Server signierte Gast-Kennung (Cookie) und den Namen im Header `x-wyt-guest-name`.
 */
export async function commentContext(
  request: Request,
  boardId: string,
): Promise<CommentContext | Response> {
  const access = await boardAccess(boardId);
  const locale = await getRequestLocale();
  const t = translator(locale);
  if (access.ok) {
    return {
      workspaceId: access.workspace.id,
      boardId: access.board.id,
      boardTitle: access.board.title,
      role: access.boardRole,
      actor: { userId: access.user.id },
      name: access.user.name,
      locale,
      t,
    };
  }
  const share = await shareAccess(boardId);
  if (!share) return access.response;
  const guestId = await guestIdFromCookie();
  let rawName = "";
  try {
    rawName = decodeURIComponent(request.headers.get("x-wyt-guest-name") ?? "");
  } catch {
    // Kaputt kodierter Name → ungültig
  }
  const name = guestNameSchema.safeParse(rawName);
  if (!guestId || !name.success) return Response.json({ error: "invalid_guest" }, { status: 400 });
  return {
    workspaceId: share.link.workspaceId,
    boardId: share.board.id,
    boardTitle: share.board.title,
    role: share.boardRole,
    actor: { guestId: `guest:${guestId}`, guestName: name.data },
    name: name.data,
    locale,
    t,
  };
}

export const canComment = (ctx: CommentContext) => hasBoardRole(ctx.role, "commenter");

/** Höchstens `commentsPerMinute` Änderungen je Person */
export function allowComment(ctx: CommentContext): boolean {
  const key = "userId" in ctx.actor ? ctx.actor.userId : ctx.actor.guestId;
  return allow(`comment:${key}`, TECH_LIMITS.commentsPerMinute, 60_000);
}

export function isMine(
  ctx: CommentContext,
  row: { authorId: string | null; guestId: string | null },
) {
  return "userId" in ctx.actor
    ? row.authorId === ctx.actor.userId
    : row.guestId === ctx.actor.guestId;
}

export function toView(ctx: CommentContext, row: CommentRow): CommentView {
  return {
    id: row.id,
    threadId: row.threadId,
    shapeId: row.shapeId,
    x: row.x,
    y: row.y,
    body: row.body,
    authorName: row.authorName ?? row.guestName ?? ctx.t("board.comments.formerMember"),
    guest: row.authorId === null,
    mine: isMine(ctx, row),
    resolvedAt: row.resolvedAt?.toISOString() ?? null,
    createdAt: row.createdAt.toISOString(),
    editedAt: row.editedAt?.toISOString() ?? null,
  };
}

/**
 * Nur erwähnte Personen, die das Board sehen dürfen (Mitglieder mit mindestens „Ansehen“) –
 * nie die handelnde Person selbst.
 */
export async function mentionTargets(ctx: CommentContext, mentions: string[]) {
  if (mentions.length === 0) return [];
  const people = await listBoardPeople(db, ctx.workspaceId, ctx.boardId);
  const self = "userId" in ctx.actor ? ctx.actor.userId : null;
  return people.filter(
    (p) =>
      mentions.includes(p.userId) &&
      p.userId !== self &&
      hasBoardRole(effectiveBoardRole(p.workspaceRole, p.boardRole), "viewer"),
  );
}

const EXCERPT = 140;

/** Erwähnungs-Mails (nach dem Speichern). Protokoll nur mit Anzahl (Regel 5). */
export async function notifyMentions(
  ctx: CommentContext,
  commentId: string,
  body: string,
  targets: { email: string }[],
): Promise<void> {
  if (targets.length === 0) return;
  const plain = mentionText(body).replace(/\s+/g, " ").trim();
  const excerpt = plain.length > EXCERPT ? `${plain.slice(0, EXCERPT - 1)}…` : plain;
  const url = `${env.APP_URL}/b/${ctx.boardId}?comment=${commentId}`;
  const { t } = ctx;
  const vars = { name: ctx.name, board: ctx.boardTitle };
  let sent = 0;
  for (const target of targets) {
    try {
      await sendMail({
        to: target.email,
        subject: t("board.comments.mail.subject", vars),
        ...buttonMail({
          heading: t("board.comments.mail.heading", vars),
          intro: t("board.comments.mail.quote", { text: excerpt }),
          button: t("board.comments.mail.button"),
          url,
          outro: t("board.comments.mail.outro"),
          lang: ctx.locale,
        }),
      });
      sent++;
    } catch {
      // Einzelne Fehler blockieren den Kommentar nicht
    }
  }
  console.info("mention mails sent", { boardId: ctx.boardId, count: sent, of: targets.length });
}
