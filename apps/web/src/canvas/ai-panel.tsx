"use client";

import type { AiErrorCode, AiTask, AiTaskResult, BoardFormat } from "@wytboard/ai";
import type { Editor, EditorState, Shape, StickyColor } from "@wytboard/canvas";
import { TECH_LIMITS } from "@wytboard/shared";
import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import { ui } from "@/components/ui";
import { useT } from "@/i18n/client";
import { boardSpecToShapes, ideasToShapes, summaryToShapes } from "./ai-shapes";
import { panel } from "./toolbar";

interface Status {
  enabled: boolean;
  configured: boolean;
  canUse: boolean;
  isAdmin: boolean;
  workspaceSlug: string;
  /** KI-Aktionen diesen Monat */
  used: number;
}

type Line =
  | { type: "status"; stage: "thinking" | "writing" }
  | { type: "result"; result: AiTaskResult; used: number }
  | { type: "error"; code: AiErrorCode };

interface Props {
  boardId: string;
  editor: Editor;
  state: EditorState;
  onNotice: (notice: string) => void;
  onClose: () => void;
}

const FORMATS: readonly (BoardFormat | "auto")[] = [
  "auto",
  "mindmap",
  "flowchart",
  "kanban",
  "stickies",
  "roadmap",
];
const EXAMPLES = ["roadmap", "retro", "flow"] as const;
/** Abstand neuer Inhalte rechts neben der Auswahl (Welteinheiten) */
const BESIDE = 80;

/** Texte der Auswahl (nur Formen mit Text; keine Namen oder Autoren – DSGVO). */
function selectionItems(shapes: readonly Shape[]) {
  return shapes
    .flatMap((s) =>
      "text" in s && typeof s.text === "string" && s.text.trim()
        ? [{ id: s.id, text: s.text.trim().slice(0, TECH_LIMITS.aiSelectionTextMaxLength) }]
        : [],
    )
    .slice(0, TECH_LIMITS.aiSelectionMaxShapes);
}

/** NDJSON-Antwort Zeile für Zeile lesen. */
async function* readLines(res: Response): AsyncGenerator<Line> {
  const reader = res.body!.getReader();
  const decoder = new TextDecoder();
  let buffer = "";
  for (;;) {
    const { done, value } = await reader.read();
    buffer += decoder.decode(value, { stream: !done });
    let nl: number;
    while ((nl = buffer.indexOf("\n")) >= 0) {
      const line = buffer.slice(0, nl).trim();
      buffer = buffer.slice(nl + 1);
      if (line) yield JSON.parse(line) as Line;
    }
    if (done) return;
  }
}

/**
 * KI-Seitenleiste (wytAI): Board aus einer Anfrage erzeugen, Auswahl clustern, zusammenfassen
 * oder um Ideen ergänzen. Ist KI im Workspace aus, steht hier, wo man sie einschaltet.
 */
export function AiPanel({ boardId, editor, state, onNotice, onClose }: Props) {
  const t = useT();
  const [status, setStatus] = useState<Status | null>(null);
  const [prompt, setPrompt] = useState("");
  const [format, setFormat] = useState<BoardFormat | "auto">("auto");
  const [stage, setStage] = useState<"thinking" | "writing" | null>(null);
  const [error, setError] = useState<string | null>(null);
  const abortRef = useRef<AbortController | null>(null);

  useEffect(() => {
    let cancelled = false;
    fetch(`/api/boards/${boardId}/ai`, { cache: "no-store" })
      .then((res) => (res.ok ? (res.json() as Promise<Status>) : null))
      .then((data) => {
        if (!cancelled && data) setStatus(data);
      })
      .catch(() => undefined);
    return () => {
      cancelled = true;
      abortRef.current?.abort();
    };
  }, [boardId]);

  void state.selectedIds;
  const selected = editor.board.selectedShapes();
  const items = selectionItems(selected);
  const busy = stage !== null;

  const apply = (result: AiTaskResult): boolean => {
    const bounds = editor.board.selectionBounds();
    const beside = bounds ? { x: bounds.maxX + BESIDE, y: bounds.minY } : undefined;
    switch (result.type) {
      case "board": {
        const shapes = boardSpecToShapes(result.board, editor.measureText);
        if (!shapes) return false;
        editor.insertShapes(shapes);
        return true;
      }
      case "cluster":
        editor.arrangeInFrames(result.groups);
        return true;
      case "summarize":
        editor.insertShapes(summaryToShapes(result.summary, editor.measureText), beside);
        return true;
      case "ideas": {
        const sticky = selected.find((s) => s.type === "sticky");
        const color: StickyColor = sticky?.type === "sticky" ? sticky.color : "yellow";
        editor.insertShapes(ideasToShapes(result.ideas, color), beside);
        return true;
      }
    }
  };

  const run = async (task: AiTask) => {
    setError(null);
    setStage("thinking");
    const abort = new AbortController();
    abortRef.current = abort;
    try {
      const res = await fetch(`/api/boards/${boardId}/ai`, {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify(task),
        signal: abort.signal,
      });
      if (!res.ok || !res.body) {
        const body = (await res.json().catch(() => null)) as { error?: string } | null;
        const code = body?.error ?? "unavailable";
        setError(
          t(
            `board.ai.errors.${code in ERROR_KEYS ? (code as keyof typeof ERROR_KEYS) : "unavailable"}`,
          ),
        );
        return;
      }
      for await (const line of readLines(res)) {
        if (line.type === "status") setStage(line.stage);
        else if (line.type === "error") setError(t(`board.ai.errors.${line.code}`));
        else {
          if (!apply(line.result)) setError(t("board.ai.errors.invalid_output"));
          else onNotice(t("board.ai.done"));
          setStatus((s) => (s ? { ...s, used: line.used } : s));
        }
      }
    } catch {
      if (!abort.signal.aborted) setError(t("board.ai.errors.unavailable"));
    } finally {
      abortRef.current = null;
      setStage(null);
    }
  };

  const submit = (e: React.FormEvent) => {
    e.preventDefault();
    if (prompt.trim().length >= 3) void run({ type: "board", prompt: prompt.trim(), format });
  };

  let body: React.ReactNode;
  if (!status) {
    body = <p className="text-text-muted">{t("board.loading")}</p>;
  } else if (!status.enabled) {
    body = (
      <div className="flex flex-col gap-2">
        <p>{t("board.ai.disabled")}</p>
        {status.isAdmin ? (
          <Link className="underline" href={`/w/${status.workspaceSlug}/einstellungen`}>
            {t("board.ai.enableLink")}
          </Link>
        ) : (
          <p className="text-text-muted">{t("board.ai.askAdmin")}</p>
        )}
      </div>
    );
  } else if (!status.configured) {
    body = (
      <div className="flex flex-col gap-2">
        <p>{t("board.ai.noKey")}</p>
        {status.isAdmin ? (
          <Link className="underline" href={`/w/${status.workspaceSlug}/einstellungen`}>
            {t("board.ai.enableLink")}
          </Link>
        ) : (
          <p className="text-text-muted">{t("board.ai.askAdmin")}</p>
        )}
      </div>
    );
  } else if (!status.canUse) {
    body = <p>{t("board.ai.noPermission")}</p>;
  } else {
    body = (
      <div className="flex flex-col gap-4">
        <form onSubmit={submit} className="flex flex-col gap-2">
          <label className="font-medium" htmlFor="ai-prompt">
            {t("board.ai.promptLabel")}
          </label>
          <textarea
            id="ai-prompt"
            className={`${ui.input} h-24 resize-none`}
            placeholder={t("board.ai.placeholder")}
            value={prompt}
            maxLength={TECH_LIMITS.aiPromptMaxLength}
            disabled={busy}
            onChange={(e) => setPrompt(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === "Enter" && (e.metaKey || e.ctrlKey)) submit(e);
            }}
          />
          <div className="flex flex-wrap gap-1">
            {EXAMPLES.map((ex) => (
              <button
                key={ex}
                type="button"
                className="rounded-ui border border-border px-2 py-0.5 text-xs hover:bg-surface-muted"
                disabled={busy}
                onClick={() => setPrompt(t(`board.ai.examples.${ex}`))}
              >
                {t(`board.ai.examples.${ex}`)}
              </button>
            ))}
          </div>
          <label className="flex items-center gap-2">
            <span>{t("board.ai.format")}</span>
            <select
              className={`${ui.input} py-1`}
              value={format}
              disabled={busy}
              onChange={(e) => setFormat(e.target.value as BoardFormat | "auto")}
            >
              {FORMATS.map((f) => (
                <option key={f} value={f}>
                  {t(`board.ai.formats.${f}`)}
                </option>
              ))}
            </select>
          </label>
          <button type="submit" className={ui.button} disabled={busy || prompt.trim().length < 3}>
            {t("board.ai.generate")}
          </button>
        </form>

        <div className="flex flex-col gap-2 border-t border-border pt-3">
          <p className="font-medium">{t("board.ai.selectionTitle")}</p>
          {items.length === 0 ? (
            <p className="text-text-muted">{t("board.ai.selectionHint")}</p>
          ) : (
            <>
              <p className="text-text-muted">{t("board.ai.selectionCount", { n: items.length })}</p>
              <div className="flex flex-wrap gap-2">
                <button
                  type="button"
                  className={ui.buttonSecondary}
                  disabled={busy || items.length < 2}
                  onClick={() => void run({ type: "cluster", items })}
                >
                  {t("board.ai.cluster")}
                </button>
                <button
                  type="button"
                  className={ui.buttonSecondary}
                  disabled={busy}
                  onClick={() => void run({ type: "summarize", items })}
                >
                  {t("board.ai.summarize")}
                </button>
                <button
                  type="button"
                  className={ui.buttonSecondary}
                  disabled={busy}
                  onClick={() => void run({ type: "ideas", items, prompt: prompt.trim() })}
                >
                  {t("board.ai.ideas")}
                </button>
              </div>
            </>
          )}
        </div>

        {busy && (
          <div role="status" className="flex items-center justify-between gap-2">
            <span>{t(`board.ai.stage.${stage}`)}</span>
            <button
              type="button"
              className={ui.buttonGhost}
              onClick={() => abortRef.current?.abort()}
            >
              {t("board.ai.cancel")}
            </button>
          </div>
        )}
        {error && (
          <p role="alert" className={ui.notice}>
            {error}
          </p>
        )}
        <p className="text-xs text-text-muted">{t("board.ai.usage", { used: status.used })}</p>
      </div>
    );
  }

  return (
    <aside
      aria-label={t("board.ai.label")}
      className={`${panel} absolute top-3 right-3 z-10 max-h-[calc(100%-6rem)] w-80 flex-col overflow-hidden p-0`}
      onPointerDown={(e) => e.stopPropagation()}
      onKeyDown={(e) => e.stopPropagation()}
    >
      <div className="flex items-center justify-between border-b border-border px-3 py-2">
        <h2 className="text-sm font-medium">{t("board.ai.title")}</h2>
        <button
          type="button"
          className="rounded-ui px-2 text-text-muted hover:bg-surface-muted"
          aria-label={t("board.ai.close")}
          onClick={onClose}
        >
          ×
        </button>
      </div>
      <div className="overflow-y-auto p-3 text-sm">{body}</div>
    </aside>
  );
}

/** Fehlercodes der API (HTTP), für die es eigene Texte gibt. */
const ERROR_KEYS = {
  ai_disabled: true,
  ai_not_configured: true,
  invalid_key: true,
  rate_limited: true,
  forbidden: true,
  invalid: true,
  unavailable: true,
} as const;
