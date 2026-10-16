"use client";

import type { Editor, Vec } from "@wytboard/canvas";
import { mentionParts, type CommentView } from "@wytboard/shared";
import { useEffect, useReducer, useState } from "react";
import { ui } from "@/components/ui";
import type { MessageKey } from "@/i18n";
import { useLocale, useT } from "@/i18n/client";
import { formatDateTime } from "@/lib/format";
import {
  decodeMentions,
  type CommentError,
  type CommentsClient,
  type CommentsSnapshot,
  type Thread,
} from "./comments-client";
import { Composer } from "./composer";

/** Abstand mehrerer Pins an derselben Form (Bildschirmpixel) */
const PIN_STACK = 26;

const ERRORS = {
  rate_limited: "board.comments.rateLimited",
  limit: "board.comments.limit",
  failed: "board.comments.error",
} as const satisfies Record<CommentError, MessageKey>;

/** Weltposition eines Threads: an einer Form oben rechts, sonst die gespeicherte Stelle. */
export function threadPosition(editor: Editor, root: CommentView): Vec {
  const shape = root.shapeId ? editor.board.store.get(root.shapeId) : null;
  if (shape) return { x: shape.x + shape.w, y: shape.y };
  return { x: root.x, y: root.y };
}

/** Neu zeichnen bei Kamera- und Formänderungen (höchstens einmal pro Frame). */
function useBoardMotion(editor: Editor): void {
  const [, bump] = useReducer((n: number) => n + 1, 0);
  useEffect(() => {
    let frame = 0;
    const schedule = () => {
      if (!frame) frame = requestAnimationFrame(() => ((frame = 0), bump()));
    };
    const offCamera = editor.onCameraChange(schedule);
    const offStore = editor.board.store.subscribe(schedule);
    return () => {
      offCamera();
      offStore();
      cancelAnimationFrame(frame);
    };
  }, [editor]);
}

function Body({ body }: { body: string }) {
  return (
    <p className="text-sm break-words whitespace-pre-wrap">
      {mentionParts(body).map((part, i) =>
        part.mention ? (
          <span key={i} className="font-medium text-brand">
            {part.text}
          </span>
        ) : (
          <span key={i}>{part.text}</span>
        ),
      )}
    </p>
  );
}

interface Props {
  editor: Editor;
  client: CommentsClient;
  snapshot: CommentsSnapshot;
  threads: Thread[];
  /** Board-Owner: darf fremde Kommentare löschen */
  isOwner: boolean;
  openId: string | null;
  onOpen: (id: string | null) => void;
  /** Neuer Kommentar an dieser Stelle (nach Klick im Kommentar-Modus) */
  draft: { world: Vec; shapeId: string | null } | null;
  onDraftDone: () => void;
  showResolved: boolean;
}

/** Kommentar-Pins über dem Canvas, geöffneter Thread und Eingabe für neue Kommentare. */
export function CommentLayer(props: Props) {
  const t = useT();
  const locale = useLocale();
  const { editor, client, snapshot, threads, openId, draft } = props;
  useBoardMotion(editor);
  const [error, setError] = useState<string | null>(null);
  const [editing, setEditing] = useState<string | null>(null);

  const visible = threads.filter((th) => props.showResolved || !th.root.resolvedAt);
  // Pins an derselben Form nebeneinander statt übereinander
  const perShape = new Map<string, number>();
  const pins = visible.map((th) => {
    const key = th.root.shapeId ?? th.root.id;
    const n = perShape.get(key) ?? 0;
    perShape.set(key, n + 1);
    const p = editor.worldToScreen(threadPosition(editor, th.root));
    return { thread: th, x: p.x + n * PIN_STACK, y: p.y };
  });
  const open = pins.find((p) => p.thread.root.id === openId) ?? null;
  const draftAt = draft ? editor.worldToScreen(draft.world) : null;

  const fail = (e: CommentError | null) => {
    setError(e ? t(ERRORS[e]) : null);
    return e === null;
  };

  const createThread = async (body: string) => {
    if (!draft) return false;
    const shape = draft.shapeId ? editor.board.store.get(draft.shapeId) : null;
    const result = await client.create({
      ...(shape ? { shapeId: shape.id } : {}),
      x: draft.world.x,
      y: draft.world.y,
      body,
    });
    if ("error" in result) return fail(result.error);
    setError(null);
    props.onDraftDone();
    props.onOpen(result.id);
    return true;
  };

  const reply = async (thread: Thread, body: string) => {
    const result = await client.create({ threadId: thread.root.id, x: 0, y: 0, body });
    return "error" in result ? fail(result.error) : fail(null);
  };

  const popover = (x: number, y: number, children: React.ReactNode, label: string) => (
    <div
      role="dialog"
      aria-label={label}
      className={`${ui.card} pointer-events-auto absolute z-20 flex max-h-[60vh] w-80 flex-col gap-3 overflow-y-auto p-3`}
      style={{ left: x + 18, top: y - 8 }}
      onPointerDown={(e) => e.stopPropagation()}
      onWheel={(e) => e.stopPropagation()}
    >
      {children}
      {error && (
        <p role="alert" className="text-sm text-text-muted">
          {error}
        </p>
      )}
    </div>
  );

  const entry = (c: CommentView, root: boolean) => (
    <article key={c.id} className="flex flex-col gap-1" data-testid="comment">
      <header className="flex items-baseline gap-2 text-xs text-text-muted">
        <span className="font-medium text-text">{c.authorName}</span>
        {c.guest && <span>· {t("board.comments.guest")}</span>}
        <span>{formatDateTime(c.createdAt, locale)}</span>
        {c.editedAt && <span>({t("board.comments.edited")})</span>}
      </header>
      {editing === c.id ? (
        <Composer
          people={snapshot.people}
          placeholder={t("board.comments.edit")}
          submitLabel={t("board.comments.save")}
          initial={decodeMentions(c.body)}
          autoFocus
          onCancel={() => setEditing(null)}
          onSubmit={async (body) => {
            const ok = fail(await client.edit(c.id, body));
            if (ok) setEditing(null);
            return ok;
          }}
        />
      ) : (
        <Body body={c.body} />
      )}
      {snapshot.canComment && editing !== c.id && (
        <div className="flex gap-1">
          {root && (
            <button
              type="button"
              className={ui.buttonGhost}
              onClick={async () => fail(await client.resolve(c.id, !c.resolvedAt))}
            >
              {c.resolvedAt ? t("board.comments.reopen") : t("board.comments.resolve")}
            </button>
          )}
          {c.mine && (
            <button type="button" className={ui.buttonGhost} onClick={() => setEditing(c.id)}>
              {t("board.comments.edit")}
            </button>
          )}
          {(c.mine || props.isOwner) && (
            <button
              type="button"
              className={ui.buttonGhost}
              onClick={async () => {
                if (!window.confirm(t("board.comments.deleteConfirm"))) return;
                if (fail(await client.remove(c.id)) && root) props.onOpen(null);
              }}
            >
              {t("board.comments.delete")}
            </button>
          )}
        </div>
      )}
    </article>
  );

  return (
    <div className="pointer-events-none absolute inset-0 overflow-hidden">
      {pins.map(({ thread, x, y }) => {
        const active = thread.root.id === openId;
        return (
          <button
            key={thread.root.id}
            type="button"
            data-testid="comment-pin"
            aria-label={t("board.comments.pin", { name: thread.root.authorName })}
            aria-pressed={active}
            className={`pointer-events-auto absolute flex size-7 -translate-y-full items-center justify-center rounded-full rounded-bl-none border-2 border-surface text-xs font-semibold shadow-soft ${thread.root.resolvedAt ? "bg-surface-muted text-text-muted" : "bg-brand text-brand-contrast"} ${active ? "ring-2 ring-brand" : ""}`}
            style={{ left: x, top: y }}
            onPointerDown={(e) => e.stopPropagation()}
            onClick={() => {
              setError(null);
              props.onOpen(active ? null : thread.root.id);
            }}
          >
            {thread.replies.length > 0 ? thread.replies.length + 1 : "💬"}
          </button>
        );
      })}

      {open &&
        popover(
          open.x,
          open.y,
          <>
            <div className="flex items-center justify-between">
              <h2 className="text-sm font-medium">
                {t("board.comments.thread", { name: open.thread.root.authorName })}
              </h2>
              <button
                type="button"
                className="rounded-ui px-2 text-text-muted hover:bg-surface-muted"
                aria-label={t("board.comments.close")}
                onClick={() => props.onOpen(null)}
              >
                ×
              </button>
            </div>
            {entry(open.thread.root, true)}
            {open.thread.replies.map((r) => (
              <div key={r.id} className="border-l-2 border-border pl-3">
                {entry(r, false)}
              </div>
            ))}
            {snapshot.canComment && (
              <Composer
                people={snapshot.people}
                placeholder={t("board.comments.replyPlaceholder")}
                submitLabel={t("board.comments.reply")}
                onSubmit={(body) => reply(open.thread, body)}
              />
            )}
          </>,
          t("board.comments.thread", { name: open.thread.root.authorName }),
        )}

      {draft &&
        draftAt &&
        popover(
          draftAt.x,
          draftAt.y,
          <Composer
            people={snapshot.people}
            placeholder={t("board.comments.placeholder")}
            submitLabel={t("board.comments.send")}
            autoFocus
            onCancel={props.onDraftDone}
            onSubmit={createThread}
          />,
          t("board.comments.tool"),
        )}
    </div>
  );
}
