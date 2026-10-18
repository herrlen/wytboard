"use client";

import { createBenchShapes, createBoardDoc, Editor, type Vec } from "@wytboard/canvas";
import { looksLikeMermaid } from "@wytboard/mermaid";
import {
  VOTABLE_TYPES,
  canEditBoard,
  canEditWhileLocked,
  limitsFor,
  type BoardRole,
} from "@wytboard/shared";
import { useEffect, useRef, useState, useSyncExternalStore } from "react";
import { saveAsTemplateAction } from "@/app/(app)/app/b/[id]/actions";
import type { Translate } from "@/i18n";
import { useT } from "@/i18n/client";
import { trackEvent } from "@/lib/analytics";
import { createAuthorResolver } from "./authors";
import { AiPanel } from "./ai-panel";
import { ContextBar } from "./context-bar";
import { CommentLayer } from "./comments/comment-layer";
import { threadsOf } from "./comments/comments-client";
import { CommentsPanel } from "./comments/comments-panel";
import { useComments } from "./comments/use-comments";
import { FramePanel } from "./frame-panel";
import { createImageProvider, imageFiles, uploadImage, UploadError } from "./images";
import { BoardPersistence, loadDocument, type SaveStatus } from "./persistence";
import { PresenceBinding, type Peer } from "./presence";
import { Presentation } from "./presentation";
import { Reactions } from "./reactions";
import { SessionClient, useSession } from "./session";
import { SessionBar } from "./session-bar";
import { bindShortcuts } from "./shortcuts";
import { SyncProvider, TicketDenied, type ConnectionStatus } from "./sync-provider";
import { presenceColorIndex, readCanvasTheme } from "./theme";
import { importMermaid } from "./mermaid";
import { importBackup } from "./backup";
import { ExportMenu } from "./export-menu";
import { VersionsPanel } from "./versions-panel";
import { Toolbar } from "./toolbar";
import { Topbar, type SidePanel } from "./topbar";
import { useEditorState } from "./use-editor-state";
import { WorkshopMenu } from "./workshop-menu";

interface Props {
  boardId: string;
  title: string;
  /** Workspace für Mitglieder; Gäste über Share-Link haben keinen */
  workspace: { slug: string; name: string } | null;
  user: { id: string; name: string };
  role: BoardRole;
  /** Basis-URL des Sync-Servers (zur Laufzeit vom Server, nicht beim Build eingebettet) */
  syncUrl: string;
  /** Workspace-Mitglied (kein Gast): darf den Stand als eigene Vorlage speichern */
  canSaveTemplate?: boolean;
  /** Namen der Workspace-Mitglieder (ID → Name) für den Sticky-Autor; Gäste bekommen keine */
  authors?: Readonly<Record<string, string>>;
  /** Gast über Share-Link: Name und Gast-ID gehen ins Ticket */
  guest?: { id: string; name: string };
  /** Plan erlaubt PDF-Export bzw. Versionen (limits.ts; bis Sprint 8 für alle) */
  pdfExport?: boolean;
  versions?: boolean;
  /** Nur Entwicklung/E2E: so viele Formen für die Messlatte erzeugen (ohne Sync, ohne Speichern) */
  bench?: number;
  /** Nur Entwicklung/E2E: window.__wytboard für Tests bereitstellen */
  testHook?: boolean;
}

declare global {
  interface Window {
    __wytboard?: Editor;
    __wytboardSync?: SyncProvider;
  }
}

const IMAGE_ACCEPT = "image/png,image/jpeg,image/gif,image/webp";
const NOTICE_MS = 5000;
const NO_PEERS: Peer[] = [];
const VOTABLE = new Set<string>(VOTABLE_TYPES);

/** Bilder nacheinander hochladen und einfügen; Fehler als kurzer Hinweis. */
async function uploadInto(
  editor: Editor,
  boardId: string,
  files: File[],
  setNotice: (notice: string | null) => void,
  t: Translate,
  screen?: Vec,
): Promise<void> {
  for (const file of files) {
    setNotice(t("board.upload.uploading"));
    try {
      const image = await uploadImage(boardId, file, t);
      editor.insertImage(image.id, image.width, image.height, screen);
      setNotice(null);
    } catch (error) {
      setNotice(error instanceof UploadError ? error.message : t("board.upload.failed"));
    }
  }
}

async function fetchTicket(boardId: string, guest?: { id: string; name: string }): Promise<string> {
  // Gast: Kennung kommt signiert aus dem Cookie, hier nur der Anzeigename
  const query = guest ? `?${new URLSearchParams({ name: guest.name })}` : "";
  const res = await fetch(`/api/boards/${boardId}/ticket${query}`, { cache: "no-store" });
  if (res.status === 401 || res.status === 403 || res.status === 404) throw new TicketDenied();
  if (!res.ok) throw new Error(`Ticket: ${res.status}`);
  return ((await res.json()) as { ticket: string }).ticket;
}

/**
 * Board-Seite im Browser: lädt den gespeicherten Stand, verbindet sich live mit dem Sync-Server,
 * zeigt die anderen Personen und speichert (live über den Sync-Server, offline per HTTP).
 * Einziger Berührungspunkt zwischen React und packages/canvas (CLAUDE.md, Regel 4).
 */
export function BoardScreen({
  boardId,
  title,
  workspace,
  user,
  role,
  syncUrl,
  canSaveTemplate,
  authors,
  guest,
  pdfExport = limitsFor("free").pdfExport,
  versions = false,
  bench,
  testHook,
}: Props) {
  const t = useT();
  const readonly = !canEditBoard(role);
  const canUpload = !readonly && !guest;
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const fileRef = useRef<HTMLInputElement>(null);
  const persistenceRef = useRef<BoardPersistence | null>(null);
  const editorRef = useRef<Editor | null>(null);
  const [editor, setEditor] = useState<Editor | null>(null);
  const [presence, setPresence] = useState<PresenceBinding | null>(null);
  const [phase, setPhase] = useState<"loading" | "ready" | "error">("loading");
  const [status, setStatus] = useState<SaveStatus>("saved");
  const [connection, setConnection] = useState<ConnectionStatus>("connecting");
  const [notice, setNotice] = useState<string | null>(null);
  const [panel, setPanel] = useState<SidePanel | null>(null);
  const togglePanel = (name: SidePanel) => setPanel((open) => (open === name ? null : name));
  /** Geöffneter Kommentar-Thread; `?comment=` öffnet ihn beim Laden (Link aus der Mail) */
  const [openComment, setOpenComment] = useState<string | null>(null);
  const [commentDraft, setCommentDraft] = useState<{
    world: Vec;
    shapeId: string | null;
  } | null>(null);
  const [placingComment, setPlacingComment] = useState(false);
  const [showResolved, setShowResolved] = useState(false);
  const [session, setSession] = useState<SessionClient | null>(null);
  const [ownClientId, setOwnClientId] = useState<number | null>(null);
  /** Präsentation läuft (ab welchem Frame) */
  const [presenting, setPresenting] = useState<{ startId?: string } | null>(null);
  /** Voting, in dem das Abstimmen pausiert ist (dann normal bearbeiten); neues Voting = aktiv */
  const [pickPausedFor, setPickPausedFor] = useState<number | null>(null);
  const state = useEditorState(editor);
  const workshop = useSession(session);
  const { locked, voting, presenter } = workshop.state;
  const canModerate = canEditBoard(role) && !bench;
  const comments = useComments(boardId, guest, session, phase === "ready" && !bench);
  const threads = threadsOf(comments.snapshot.comments);
  const panels: SidePanel[] = [
    "frames",
    "comments",
    ...(guest || bench || !versions ? [] : (["versions"] as const)),
    // KI nur für Workspace-Mitglieder mit Bearbeiten-Recht (Server prüft zusätzlich)
    ...(guest || bench || readonly ? [] : (["ai"] as const)),
  ];
  const peers = useSyncExternalStore(
    (cb) => presence?.subscribe(cb) ?? (() => {}),
    () => presence?.getPeers() ?? NO_PEERS,
    () => NO_PEERS,
  );
  const following = useSyncExternalStore(
    (cb) => presence?.subscribe(cb) ?? (() => {}),
    () => presence?.getFollowing() ?? null,
    () => null,
  );

  useEffect(() => {
    let cancelled = false;
    let teardown: (() => void) | null = null;

    void (async () => {
      let initial: Uint8Array;
      try {
        initial = await loadDocument(boardId);
        // Text erst mit der richtigen Schrift messen
        await document.fonts?.ready;
      } catch {
        if (!cancelled) setPhase("error");
        return;
      }
      const canvas = canvasRef.current;
      if (cancelled || !canvas) return;

      const doc = createBoardDoc(initial);
      // Sitzungskanal (Timer, Voting …) – sendet über den Provider, sobald er steht
      let sessionClient: SessionClient | null = null;
      // Reichweitenmessung: einmal je geöffnetem Board, nicht bei jedem Neuverbinden
      let joined = false;
      // Benchmark: ohne Sync und ohne Speichern (die Formen landen nie in der Datenbank)
      const provider = bench
        ? null
        : new SyncProvider({
            doc,
            boardId,
            url: syncUrl,
            ticket: () => fetchTicket(boardId, guest),
            onStatus: (next) => {
              setConnection(next);
              persistenceRef.current?.setLive(next === "connected");
              if (next === "connected" && !joined) {
                joined = true;
                trackEvent("Collab", "Session joined", guest ? "guest" : "member");
              }
            },
            onSession: (message) => sessionClient?.receive(message),
          });
      if (provider) sessionClient = new SessionClient((command) => provider.sendSession(command));
      const binding = provider
        ? new PresenceBinding(provider, {
            id: user.id,
            name: user.name,
            color: presenceColorIndex(user.id),
          })
        : null;
      const resolveAuthor = createAuthorResolver({
        self: user,
        members: authors ?? null,
        online: () => (binding?.getPeers() ?? []).map((p) => p.user),
        labels: { guest: t("board.author.guest"), former: t("board.author.former") },
      });
      const instance = new Editor({
        canvas,
        doc,
        theme: readCanvasTheme(),
        readonly,
        images: createImageProvider(),
        labels: {
          frame: t("board.frameName"),
          kanban: t("board.kanban.name"),
          kanbanColumns: [t("board.kanban.todo"), t("board.kanban.doing"), t("board.kanban.done")],
          newColumn: t("board.kanban.newColumn"),
          addCard: t("board.kanban.addCard"),
        },
        onPresence: binding?.publish,
        onUserInput: binding?.stopFollowing,
        authorId: user.id,
        resolveAuthor,
      });
      binding?.attach(instance);
      // HTTP-Speichern nur für Mitglieder mit Schreibrecht – als Rückfall, solange nicht live
      const persistence =
        readonly || bench || guest ? null : new BoardPersistence(boardId, doc, setStatus);
      persistence?.attach(instance);
      persistence?.setLive(provider?.connected ?? false);
      persistenceRef.current = persistence;
      if (bench) {
        instance.board.createShapes(createBenchShapes(bench));
        instance.zoomToFit();
      }
      if (testHook) {
        window.__wytboard = instance;
        if (provider) window.__wytboardSync = provider;
      }

      const unbind = bindShortcuts(instance, {
        onPasteImages: (files) => {
          if (canUpload) void uploadInto(instance, boardId, files, setNotice, t);
        },
        onEscape: binding?.stopFollowing,
        // Mermaid-Text aus der Zwischenablage wird zu Formen
        onPasteText: (text) => {
          if (readonly || !looksLikeMermaid(text)) return false;
          const result = importMermaid(instance, text, t);
          setNotice(result.message);
          return true;
        },
      });
      const dark = window.matchMedia("(prefers-color-scheme: dark)");
      const onScheme = () => instance.setTheme(readCanvasTheme());
      dark.addEventListener("change", onScheme);

      editorRef.current = instance;
      teardown = () => {
        editorRef.current = null;
        dark.removeEventListener("change", onScheme);
        unbind();
        if (window.__wytboard === instance) delete window.__wytboard;
        if (window.__wytboardSync === provider) delete window.__wytboardSync;
        persistence?.dispose();
        persistenceRef.current = null;
        binding?.destroy();
        sessionClient?.destroy();
        provider?.destroy();
        instance.destroy();
      };
      setEditor(instance);
      setPresence(binding);
      setSession(sessionClient);
      setOwnClientId(provider?.awareness.clientID ?? null);
      setPhase("ready");
    })();

    return () => {
      cancelled = true;
      teardown?.();
      setEditor(null);
      setPresence(null);
      setSession(null);
    };
    // Board, Rechte und Testoptionen gelten für die Lebensdauer der Seite
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Sperre und Präsentation schalten den Lesemodus (Rechte prüft trotzdem der Server)
  const canEditNow = canEditWhileLocked(role, locked) && !presenting;
  useEffect(() => {
    editor?.setReadonly(!canEditNow);
  }, [editor, canEditNow]);

  // Abstimmen: Klick auf eine Form vergibt einen Punkt, Alt+Klick nimmt ihn zurück
  const voteScope = voting?.scope ?? null;
  const votingId = voting?.status === "open" ? voting.id : null;
  const pickActive = votingId !== null && pickPausedFor !== votingId && !presenting;
  useEffect(() => {
    if (!editor || !session || !pickActive) return;
    const scope = voteScope ? new Set(voteScope) : null;
    editor.setPicker({
      accepts: (s) => VOTABLE.has(s.type) && (!scope || scope.has(s.id)),
      pick: (id, alt) => session.send({ t: "vote.cast", shapeId: id, delta: alt ? -1 : 1 }),
    });
    return () => editor.setPicker(null);
  }, [editor, session, pickActive, voteScope]);

  // Punkte an den Formen: während des Votings nur die eigenen, danach alle
  useEffect(() => {
    if (!editor) return;
    if (!voting) return editor.setBadges(null);
    const mine = workshop.myVotes;
    const counts = voting.status === "closed" && voting.totals ? voting.totals : mine;
    editor.setBadges(
      new Map(
        Object.entries(counts).map(([id, count]) => [
          id,
          { count, highlight: (mine[id] ?? 0) > 0 },
        ]),
      ),
    );
  }, [editor, voting, workshop.myVotes]);

  // „Alle zu mir holen“: Sicht übernehmen (beendet ein laufendes Folgen)
  useEffect(() => {
    if (!editor || !session) return;
    return session.onEvent((event) => {
      if (event.t === "restored") {
        setNotice(t("board.versions.restoredBy", { name: event.by, at: event.at }));
        return;
      }
      if (event.t !== "summon") return;
      presence?.stopFollowing();
      editor.followView(event.view);
      setNotice(t("board.workshop.summoned", { name: event.by }));
    });
  }, [editor, session, presence, t]);

  // Kommentar-Modus: nächster Klick setzt einen Kommentar (auch für Kommentieren-Gäste)
  const canComment = comments.snapshot.canComment;
  useEffect(() => {
    if (!editor || !placingComment || !canComment) return;
    editor.setPlacing((at) => {
      setPlacingComment(false);
      setOpenComment(null);
      setCommentDraft(at);
    });
    return () => editor.setPlacing(null);
  }, [editor, placingComment, canComment]);

  // Taste C: Kommentar setzen (nicht beim Schreiben, nicht mit Strg/Cmd)
  useEffect(() => {
    if (!canComment) return;
    const onKey = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null;
      if (target?.closest("input, textarea, select, [contenteditable=true]")) return;
      if (e.key.toLowerCase() !== "c" || e.metaKey || e.ctrlKey || e.altKey) return;
      e.preventDefault();
      e.stopImmediatePropagation();
      setPlacingComment((on) => !on);
    };
    window.addEventListener("keydown", onKey, { capture: true });
    return () => window.removeEventListener("keydown", onKey, { capture: true });
  }, [canComment]);

  // Link aus der Erwähnungs-Mail: ?comment=<id> öffnet den Thread nach dem ersten Laden
  const commentsClient = comments.client;
  useEffect(() => {
    if (!editor || !commentsClient) return;
    const id = new URLSearchParams(window.location.search).get("comment");
    if (!id) return;
    const off = commentsClient.subscribe(() => {
      const thread = threadsOf(commentsClient.getSnapshot().comments).find(
        (th) => th.root.id === id || th.replies.some((r) => r.id === id),
      );
      off();
      if (!thread) return;
      const shape = thread.root.shapeId ? editor.board.store.get(thread.root.shapeId) : null;
      const at = shape
        ? { x: shape.x + shape.w, y: shape.y }
        : { x: thread.root.x, y: thread.root.y };
      editor.followView({ x: at.x, y: at.y, z: Math.max(editor.getView().z, 0.75) });
      setShowResolved(!!thread.root.resolvedAt);
      setOpenComment(thread.root.id);
    });
    return off;
  }, [editor, commentsClient]);

  // Wer einer Präsentation folgt, sieht die Folie hervorgehoben
  const watching = presenter !== null && following === presenter.clientId;
  const watchedFrame = watching && !presenting ? presenter.frameId : null;
  useEffect(() => {
    if (!editor || presenting) return;
    editor.setSpotlight(watchedFrame);
  }, [editor, presenting, watchedFrame]);

  useEffect(() => {
    if (!notice) return;
    const timer = setTimeout(() => setNotice(null), NOTICE_MS);
    return () => clearTimeout(timer);
  }, [notice]);

  const upload = (files: File[], screen?: Vec) => {
    const target = editorRef.current;
    if (target && canUpload) void uploadInto(target, boardId, files, setNotice, t, screen);
  };

  const onImportBackup = async (file: File): Promise<string | null> => {
    const target = editorRef.current;
    if (!target) return t("board.loading");
    const result = await importBackup(target, boardId, file, t);
    if (!result.ok) {
      return result.reason === "too_large" ? t("board.import.tooLarge") : t("board.import.invalid");
    }
    setNotice(
      result.imagesFailed > 0
        ? `${t("board.import.imported", { n: result.shapes })} ${t("board.import.imagesFailed", { n: result.imagesFailed })}`
        : t("board.import.imported", { n: result.shapes }),
    );
    return null;
  };

  const onImportMermaid = (source: string) => {
    const target = editorRef.current;
    if (!target) return { ok: false as const, message: t("board.loading") };
    const result = importMermaid(target, source, t);
    if (result.ok) setNotice(result.message);
    return result;
  };

  /** Erst den aktuellen Stand sicher speichern, dann auf dem Server kopieren. */
  const saveTemplate = async (name: string) => {
    await persistenceRef.current?.saveSnapshot();
    return saveAsTemplateAction(boardId, name);
  };

  const onDrop = (e: React.DragEvent) => {
    const files = imageFiles(e.dataTransfer);
    if (files.length === 0 || !canUpload) return;
    e.preventDefault();
    const rect = canvasRef.current?.getBoundingClientRect();
    const screen = rect ? { x: e.clientX - rect.left, y: e.clientY - rect.top } : undefined;
    upload(files, screen);
  };

  return (
    <div className="flex h-dvh flex-col bg-surface-muted">
      {!presenting && (
        <Topbar
          boardId={boardId}
          title={title}
          workspace={workspace}
          role={role}
          guest={!!guest}
          status={status}
          connection={bench ? null : connection}
          peers={peers}
          following={following}
          onFollow={(clientId) => presence?.follow(clientId)}
          onRetry={() => persistenceRef.current?.flush()}
          onSaveTemplate={canSaveTemplate && !bench ? saveTemplate : undefined}
          onImportMermaid={readonly ? undefined : onImportMermaid}
          onImportBackup={readonly || guest ? undefined : onImportBackup}
          exportMenu={
            editor && !bench
              ? (close) => (
                  <ExportMenu editor={editor} title={title} pdfExport={pdfExport} onClose={close} />
                )
              : undefined
          }
          panels={panels}
          panel={panel}
          onPanel={togglePanel}
          workshop={
            editor && canModerate
              ? (close) => (
                  <WorkshopMenu
                    editor={editor}
                    state={workshop.state}
                    canLock={role === "owner"}
                    selected={state?.selectedIds ?? []}
                    connected={connection === "connected"}
                    send={(command) => session?.send(command) ?? false}
                    onClose={close}
                  />
                )
              : undefined
          }
        />
      )}
      <main
        className="relative min-h-0 flex-1 overflow-hidden"
        onDragOver={(e) => {
          if (canUpload && e.dataTransfer.types.includes("Files")) e.preventDefault();
        }}
        onDrop={onDrop}
      >
        <canvas
          ref={canvasRef}
          aria-label={t("board.canvasLabel")}
          className="absolute inset-0 block size-full touch-none select-none"
          data-testid="board-canvas"
        />
        {phase !== "ready" && (
          <p
            role={phase === "error" ? "alert" : "status"}
            className="absolute inset-0 flex items-center justify-center text-sm text-text-muted"
          >
            {phase === "error" ? t("board.loadError") : t("board.loading")}
          </p>
        )}
        {editor && state && !presenting && (
          <>
            <Toolbar
              editor={editor}
              state={state}
              onPickImage={canUpload && canEditNow ? () => fileRef.current?.click() : undefined}
              readonlyLabel={locked && canEditBoard(role) ? t("board.workshop.locked") : undefined}
            />
            <ContextBar editor={editor} state={state} />
            {panel === "frames" && (
              <FramePanel
                editor={editor}
                readonly={state.readonly}
                onClose={() => setPanel(null)}
                onPresent={(startId) => {
                  setPanel(null);
                  presence?.stopFollowing();
                  setPresenting({ startId });
                }}
              />
            )}
            {session && <Reactions editor={editor} session={session} />}
            {comments.client && (
              <CommentLayer
                editor={editor}
                client={comments.client}
                snapshot={comments.snapshot}
                threads={threads}
                isOwner={role === "owner"}
                openId={openComment}
                onOpen={(id) => {
                  setOpenComment(id);
                  if (id) setCommentDraft(null);
                }}
                draft={commentDraft}
                onDraftDone={() => setCommentDraft(null)}
                showResolved={showResolved}
              />
            )}
            {panel === "ai" && (
              <AiPanel
                boardId={boardId}
                editor={editor}
                state={state}
                onNotice={setNotice}
                onClose={() => setPanel(null)}
              />
            )}
            {panel === "versions" && (
              <VersionsPanel
                boardId={boardId}
                editor={editor}
                session={session}
                connected={connection === "connected"}
                onNotice={setNotice}
                onClose={() => setPanel(null)}
              />
            )}
            {panel === "comments" && (
              <CommentsPanel
                editor={editor}
                threads={threads}
                canComment={comments.snapshot.canComment}
                showResolved={showResolved}
                onShowResolved={setShowResolved}
                placing={placingComment}
                onTogglePlacing={() => setPlacingComment((on) => !on)}
                onOpen={(id) => {
                  setCommentDraft(null);
                  setOpenComment(id);
                }}
                onClose={() => setPanel(null)}
              />
            )}
          </>
        )}
        {editor && presenting && (
          <Presentation
            editor={editor}
            session={session}
            ownClientId={ownClientId}
            startId={presenting.startId}
            onExit={() => setPresenting(null)}
          />
        )}
        <div className="pointer-events-none absolute top-3 left-1/2 z-10 flex -translate-x-1/2 flex-col items-center gap-2 [&>*]:pointer-events-auto">
          {editor && session && (
            <SessionBar
              editor={editor}
              session={session}
              snapshot={workshop}
              canModerate={canModerate}
              picking={pickActive}
              onTogglePicking={() => setPickPausedFor((p) => (p === votingId ? null : votingId))}
              onWatch={(clientId) => presence?.follow(clientId)}
              watching={watching}
              ownClientId={ownClientId}
            />
          )}
          {notice && (
            <p
              role="status"
              className="rounded-ui border border-border bg-surface-raised px-4 py-2 text-sm shadow-soft"
            >
              {notice}
            </p>
          )}
        </div>
        {canUpload && (
          <input
            ref={fileRef}
            type="file"
            accept={IMAGE_ACCEPT}
            multiple
            hidden
            data-testid="image-input"
            onChange={(e) => {
              const files = [...(e.target.files ?? [])];
              e.target.value = "";
              upload(files);
            }}
          />
        )}
      </main>
    </div>
  );
}
