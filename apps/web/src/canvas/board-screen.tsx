"use client";

import { createBenchShapes, createBoardDoc, Editor, type Vec } from "@wytboard/canvas";
import { useEffect, useRef, useState } from "react";
import { t } from "@/i18n";
import { ContextBar } from "./context-bar";
import { createImageProvider, imageFiles, uploadImage, UploadError } from "./images";
import { BoardPersistence, loadDocument, type SaveStatus } from "./persistence";
import { bindShortcuts } from "./shortcuts";
import { readCanvasTheme } from "./theme";
import { Toolbar } from "./toolbar";
import { Topbar } from "./topbar";
import { useEditorState } from "./use-editor-state";

interface Props {
  boardId: string;
  title: string;
  workspace: { slug: string; name: string };
  userName: string;
  readonly: boolean;
  /** Nur Entwicklung/E2E: so viele Formen für die Messlatte erzeugen (wird nicht gespeichert) */
  bench?: number;
  /** Nur Entwicklung/E2E: window.__wytboard für Tests bereitstellen */
  testHook?: boolean;
}

declare global {
  interface Window {
    __wytboard?: Editor;
  }
}

const IMAGE_ACCEPT = "image/png,image/jpeg,image/gif,image/webp";
const NOTICE_MS = 5000;

/** Bilder nacheinander hochladen und einfügen; Fehler als kurzer Hinweis. */
async function uploadInto(
  editor: Editor,
  boardId: string,
  files: File[],
  setNotice: (notice: string | null) => void,
  screen?: Vec,
): Promise<void> {
  for (const file of files) {
    setNotice(t("board.upload.uploading"));
    try {
      const image = await uploadImage(boardId, file);
      editor.insertImage(image.id, image.width, image.height, screen);
      setNotice(null);
    } catch (error) {
      setNotice(error instanceof UploadError ? error.message : t("board.upload.failed"));
    }
  }
}

/**
 * Board-Seite im Browser: lädt den gespeicherten Stand, bettet die Canvas-Engine ein und speichert
 * Änderungen. Einziger Berührungspunkt zwischen React und packages/canvas (CLAUDE.md, Regel 4).
 */
export function BoardScreen({
  boardId,
  title,
  workspace,
  userName,
  readonly,
  bench,
  testHook,
}: Props) {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const fileRef = useRef<HTMLInputElement>(null);
  const persistenceRef = useRef<BoardPersistence | null>(null);
  const editorRef = useRef<Editor | null>(null);
  const [editor, setEditor] = useState<Editor | null>(null);
  const [phase, setPhase] = useState<"loading" | "ready" | "error">("loading");
  const [status, setStatus] = useState<SaveStatus>("saved");
  const [notice, setNotice] = useState<string | null>(null);
  const state = useEditorState(editor);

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
      const instance = new Editor({
        canvas,
        doc,
        theme: readCanvasTheme(),
        readonly,
        images: createImageProvider(),
        labels: { frame: t("board.frameName") },
      });
      // Benchmark-Formen landen nie in der Datenbank
      const persistence = readonly || bench ? null : new BoardPersistence(boardId, doc, setStatus);
      persistence?.attach(instance);
      persistenceRef.current = persistence;
      if (bench) {
        instance.board.createShapes(createBenchShapes(bench));
        instance.zoomToFit();
      }
      if (testHook) window.__wytboard = instance;

      const unbind = bindShortcuts(instance, {
        onPasteImages: (files) => {
          if (!readonly) void uploadInto(instance, boardId, files, setNotice);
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
        persistence?.dispose();
        persistenceRef.current = null;
        instance.destroy();
      };
      setEditor(instance);
      setPhase("ready");
    })();

    return () => {
      cancelled = true;
      teardown?.();
      setEditor(null);
    };
    // Board, Rechte und Testoptionen gelten für die Lebensdauer der Seite
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    if (!notice) return;
    const timer = setTimeout(() => setNotice(null), NOTICE_MS);
    return () => clearTimeout(timer);
  }, [notice]);

  const upload = (files: File[], screen?: Vec) => {
    const target = editorRef.current;
    if (target && !readonly) void uploadInto(target, boardId, files, setNotice, screen);
  };

  const onDrop = (e: React.DragEvent) => {
    const files = imageFiles(e.dataTransfer);
    if (files.length === 0 || readonly) return;
    e.preventDefault();
    const rect = canvasRef.current?.getBoundingClientRect();
    const screen = rect ? { x: e.clientX - rect.left, y: e.clientY - rect.top } : undefined;
    upload(files, screen);
  };

  return (
    <div className="flex h-dvh flex-col bg-surface-muted">
      <Topbar
        boardId={boardId}
        title={title}
        workspace={workspace}
        userName={userName}
        canEdit={!readonly}
        status={status}
        onRetry={() => persistenceRef.current?.flush()}
      />
      <main
        className="relative min-h-0 flex-1 overflow-hidden"
        onDragOver={(e) => {
          if (!readonly && e.dataTransfer.types.includes("Files")) e.preventDefault();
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
        {editor && state && (
          <>
            <Toolbar editor={editor} state={state} onPickImage={() => fileRef.current?.click()} />
            <ContextBar editor={editor} state={state} />
          </>
        )}
        {notice && (
          <p
            role="status"
            className="absolute top-3 left-1/2 -translate-x-1/2 rounded-ui border border-border bg-surface-raised px-4 py-2 text-sm shadow-soft"
          >
            {notice}
          </p>
        )}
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
      </main>
    </div>
  );
}
