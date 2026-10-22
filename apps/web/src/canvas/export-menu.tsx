"use client";

import type { Editor, FrameEntry } from "@wytboard/canvas";
import { useEffect, useState } from "react";
import { ui } from "@/components/ui";
import { useT } from "@/i18n/client";
import { trackEvent } from "@/lib/analytics";
import {
  download,
  exportBackup,
  ExportError,
  exportPdf,
  exportPng,
  exportSvg,
  fileName,
  type ExportScope,
} from "./export";

const SCALES = [1, 2, 3];

type ExportKind = "png" | "svg" | "pdf" | "json";

interface Props {
  editor: Editor;
  title: string;
  pdfExport: boolean;
  onClose: () => void;
}

/** Popover „Exportieren“: PNG (mit Bereich und Auflösung), SVG, PDF und JSON-Backup. */
export function ExportMenu({ editor, title, pdfExport, onClose }: Props) {
  const t = useT();
  const [selection] = useState(() => editor.board.getSelection().length);
  const [frames] = useState<FrameEntry[]>(() => editor.frameEntries());
  const [scope, setScope] = useState(selection > 0 ? "selection" : "board");
  const [scale, setScale] = useState(2);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && onClose();
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onClose]);

  const target = (): ExportScope =>
    scope === "board"
      ? { kind: "board" }
      : scope === "selection"
        ? { kind: "selection" }
        : { kind: "frame", id: scope.slice("frame:".length) };

  const run = async (make: () => Promise<Blob>, ext: string, kind: ExportKind) => {
    setBusy(true);
    setError(null);
    try {
      download(await make(), fileName(title, ext));
      trackEvent("Export", kind);
      onClose();
    } catch (e) {
      const reason = e instanceof ExportError ? e.reason : "failed";
      setError(
        reason === "empty"
          ? t("board.export.empty")
          : reason === "too_large"
            ? t("board.export.tooLarge")
            : t("board.export.failed"),
      );
    } finally {
      setBusy(false);
    }
  };

  return (
    <div
      role="dialog"
      aria-label={t("board.export.label")}
      className={`${ui.card} absolute top-full right-2 z-30 md:right-0 mt-2 flex w-80 max-w-[calc(100vw-2rem)] flex-col gap-3 p-4 text-sm`}
    >
      <label className="flex flex-col gap-1">
        <span className={ui.label}>{t("board.export.scope")}</span>
        <select className={ui.input} value={scope} onChange={(e) => setScope(e.target.value)}>
          <option value="board">{t("board.export.scopeBoard")}</option>
          {selection > 0 && (
            <option value="selection">{t("board.export.scopeSelection", { n: selection })}</option>
          )}
          {frames.map((f) => (
            <option key={f.id} value={`frame:${f.id}`}>
              {t("board.export.scopeFrame", { name: f.name || t("board.frameName") })}
            </option>
          ))}
        </select>
      </label>
      <fieldset className="flex items-center gap-2">
        <legend className={`${ui.label} mb-1`}>{t("board.export.scale")}</legend>
        {SCALES.map((s) => (
          <button
            key={s}
            type="button"
            className={ui.buttonSecondary}
            aria-pressed={scale === s}
            onClick={() => setScale(s)}
          >
            {s}×
          </button>
        ))}
      </fieldset>
      <div className="flex flex-col gap-2">
        <button
          type="button"
          className={ui.button}
          disabled={busy}
          onClick={() => run(() => exportPng(editor, target(), scale), "png", "png")}
        >
          {t("board.export.png")}
        </button>
        <button
          type="button"
          className={ui.buttonSecondary}
          disabled={busy}
          onClick={() => run(() => exportSvg(editor, target()), "svg", "svg")}
        >
          {t("board.export.svg")}
        </button>
        <button
          type="button"
          className={ui.buttonSecondary}
          disabled={busy || !pdfExport}
          title={pdfExport ? undefined : t("board.export.noPlan")}
          onClick={() => run(() => exportPdf(editor, title), "pdf", "pdf")}
        >
          {t("board.export.pdf")}
        </button>
        <button
          type="button"
          className={ui.buttonSecondary}
          disabled={busy}
          onClick={() => run(() => exportBackup(editor, title), "wytboard.json", "json")}
        >
          {t("board.export.json")}
        </button>
      </div>
      {busy && <p role="status">{t("board.export.working")}</p>}
      {error && (
        <p role="alert" className={ui.notice}>
          {error}
        </p>
      )}
    </div>
  );
}
