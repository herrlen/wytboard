"use client";

import { createBenchShapes, createBoardDoc, Editor } from "@wytboard/canvas";
import { useEffect, useRef, useState } from "react";
import { t } from "@/i18n";
import { bindShortcuts } from "./shortcuts";
import { readCanvasTheme } from "./theme";
import { Toolbar } from "./toolbar";
import { useEditorState } from "./use-editor-state";

interface Props {
  readonly: boolean;
  /** Nur Entwicklung/E2E: so viele Formen für die Messlatte erzeugen */
  bench?: number;
  /** Nur Entwicklung/E2E: window.__wytboard für Tests bereitstellen */
  testHook?: boolean;
}

declare global {
  interface Window {
    __wytboard?: Editor;
  }
}

/**
 * Bettet die Canvas-Engine ein. Einziger Berührungspunkt zwischen React und packages/canvas
 * (CLAUDE.md, Regel 4). Ab Sprint 2b/3 kommt das Dokument aus Persistenz bzw. Sync.
 */
export function BoardCanvas({ readonly, bench, testHook }: Props) {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const [editor, setEditor] = useState<Editor | null>(null);
  const state = useEditorState(editor);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const doc = createBoardDoc();
    const instance = new Editor({ canvas, doc, theme: readCanvasTheme(), readonly });
    if (bench) {
      instance.board.createShapes(createBenchShapes(bench));
      instance.zoomToFit();
    }
    if (testHook) window.__wytboard = instance;

    const unbind = bindShortcuts(instance);
    const dark = window.matchMedia("(prefers-color-scheme: dark)");
    const onScheme = () => instance.setTheme(readCanvasTheme());
    dark.addEventListener("change", onScheme);
    setEditor(instance);

    return () => {
      dark.removeEventListener("change", onScheme);
      unbind();
      if (window.__wytboard === instance) delete window.__wytboard;
      instance.destroy();
      doc.destroy();
      setEditor(null);
    };
    // readonly wird unten separat nachgeführt; Bench und Test-Hook gelten nur beim Start
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    editor?.setReadonly(readonly);
  }, [editor, readonly]);

  return (
    <div className="relative h-full w-full overflow-hidden">
      <canvas
        ref={canvasRef}
        aria-label={t("board.canvasLabel")}
        className="absolute inset-0 block size-full touch-none select-none"
        data-testid="board-canvas"
      />
      {editor && state && <Toolbar editor={editor} state={state} />}
    </div>
  );
}
