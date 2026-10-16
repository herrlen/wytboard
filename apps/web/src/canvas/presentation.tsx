"use client";

import type { Editor } from "@wytboard/canvas";
import { useEffect, useState } from "react";
import { useT } from "@/i18n/client";
import type { SessionClient } from "./session";
import { iconButton, panel } from "./toolbar";

/** Rand um die Folie (Bildschirmpixel) – unten sitzt die Steuerleiste */
const SLIDE_PADDING = 72;

interface Props {
  editor: Editor;
  /** Fehlt ohne Sync (Benchmark): dann sieht niemand sonst die Präsentation */
  session: SessionClient | null;
  ownClientId: number | null;
  /** Frame, mit dem die Präsentation beginnt (sonst der erste) */
  startId?: string;
  onExit: () => void;
}

/**
 * Präsentationsmodus: Frames in der Reihenfolge der Frame-Liste als Folien, Umgebung abgedunkelt.
 * Pfeiltasten, Leertaste und Bild auf/ab blättern, Esc beendet. Andere sehen „… präsentiert“ und
 * können über das Folgen mitschauen.
 */
export function Presentation({ editor, session, ownClientId, startId, onExit }: Props) {
  const t = useT();
  const [index, setIndex] = useState(() =>
    Math.max(
      0,
      editor.frameEntries().findIndex((f) => f.id === startId),
    ),
  );
  const frames = editor.frameEntries();
  const total = frames.length;
  const current = frames[Math.min(index, total - 1)];
  const currentId = current?.id ?? null;

  // Folie zeigen und den anderen melden
  useEffect(() => {
    if (!currentId) return;
    const show = () => {
      editor.setSpotlight(currentId);
      editor.zoomToShape(currentId, { select: false, padding: SLIDE_PADDING });
    };
    show();
    if (ownClientId !== null) {
      session?.send({ t: "present", frameId: currentId, clientId: ownClientId });
    }
    // Größe ändert sich (Vollbild an/aus): Folie neu einpassen
    window.addEventListener("resize", show);
    return () => window.removeEventListener("resize", show);
  }, [editor, session, ownClientId, currentId]);

  useEffect(() => {
    editor.board.select([]);
    void document.documentElement.requestFullscreen?.().catch(() => {});
    return () => {
      editor.setSpotlight(null);
      if (ownClientId !== null) {
        session?.send({ t: "present", frameId: null, clientId: ownClientId });
      }
      if (document.fullscreenElement) void document.exitFullscreen().catch(() => {});
    };
  }, [editor, session, ownClientId]);

  // Tasten vor den Editor-Kürzeln abfangen (Pfeile würden sonst Formen verschieben)
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const next = ["ArrowRight", "ArrowDown", "PageDown", " ", "Enter"].includes(e.key);
      const prev = ["ArrowLeft", "ArrowUp", "PageUp", "Backspace"].includes(e.key);
      if (e.key === "Escape") onExit();
      else if (next) setIndex((i) => Math.min(i + 1, total - 1));
      else if (prev) setIndex((i) => Math.max(i - 1, 0));
      else if (e.key === "Home") setIndex(0);
      else if (e.key === "End") setIndex(total - 1);
      else return;
      e.preventDefault();
      e.stopImmediatePropagation();
    };
    window.addEventListener("keydown", onKey, { capture: true });
    return () => window.removeEventListener("keydown", onKey, { capture: true });
  }, [onExit, total]);

  // Vollbild per Browser beendet (Esc): Präsentation bleibt, nur Vollbild ist weg – gewollt

  if (!current) {
    return (
      <div
        className={`${panel} absolute bottom-3 left-1/2 -translate-x-1/2 items-center px-3 py-2 text-sm`}
      >
        {t("board.present.noFrames")}
        <button
          type="button"
          className={iconButton}
          aria-label={t("board.present.exit")}
          onClick={onExit}
        >
          ×
        </button>
      </div>
    );
  }

  return (
    <div
      role="group"
      aria-label={t("board.present.label")}
      className={`${panel} absolute bottom-3 left-1/2 z-10 -translate-x-1/2 items-center`}
      title={t("board.present.hint")}
      data-testid="presentation"
      onPointerDown={(e) => e.stopPropagation()}
    >
      <button
        type="button"
        className={iconButton}
        aria-label={t("board.present.prev")}
        disabled={index === 0}
        onClick={() => setIndex((i) => Math.max(i - 1, 0))}
      >
        ‹
      </button>
      <span className="min-w-28 px-2 text-center text-sm">
        <span className="block max-w-40 truncate font-medium">
          {current.name || t("board.frameName")}
        </span>
        <span className="text-xs text-text-muted" data-testid="slide-number">
          {t("board.present.slide", { n: index + 1, total })}
        </span>
      </span>
      <button
        type="button"
        className={iconButton}
        aria-label={t("board.present.next")}
        disabled={index >= total - 1}
        onClick={() => setIndex((i) => Math.min(i + 1, total - 1))}
      >
        ›
      </button>
      <button
        type="button"
        className={iconButton}
        aria-label={t("board.present.exit")}
        title={t("board.present.exit")}
        onClick={onExit}
      >
        ×
      </button>
    </div>
  );
}
