"use client";

import { TECH_LIMITS } from "@wytboard/shared";
import { useEffect, useState } from "react";
import { ui } from "@/components/ui";
import { useT } from "@/i18n/client";
import type { MermaidImport } from "./mermaid";

const EXAMPLE = `flowchart TD
  A[Idee] --> B{Machbar?}
  B -->|ja| C[Umsetzen]
  B -->|nein| D[Verwerfen]`;

interface Props {
  onImport: (source: string) => MermaidImport;
  /** JSON-Backup einfügen; liefert einen Fehlertext oder null (fertig) */
  onImportBackup?: (file: File) => Promise<string | null>;
  onClose: () => void;
}

/** Popover: Mermaid-Text (Flowchart oder Sequenzdiagramm) einfügen und als Formen anlegen. */
export function MermaidDialog({ onImport, onImportBackup, onClose }: Props) {
  const t = useT();
  const [source, setSource] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [tab, setTab] = useState<"mermaid" | "backup">("mermaid");
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && onClose();
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onClose]);

  const submit = (e: React.FormEvent) => {
    e.preventDefault();
    const result = onImport(source);
    if (result.ok) onClose();
    else setError(result.message);
  };

  return (
    <form
      onSubmit={submit}
      role="dialog"
      aria-labelledby="mermaid-title"
      className={`${ui.card} absolute top-full right-2 z-30 md:right-0 mt-2 flex w-[28rem] max-w-[calc(100vw-2rem)] flex-col gap-3 p-4 text-sm`}
    >
      <h2 id="mermaid-title" className="font-medium">
        {t("board.mermaid.title")}
      </h2>
      {onImportBackup && (
        <div role="tablist" className="flex gap-1">
          {(["mermaid", "backup"] as const).map((name) => (
            <button
              key={name}
              type="button"
              role="tab"
              aria-selected={tab === name}
              className={`${ui.buttonGhost} aria-selected:bg-surface-muted aria-selected:text-text`}
              onClick={() => {
                setTab(name);
                setError(null);
              }}
            >
              {name === "mermaid" ? t("board.import.tabMermaid") : t("board.import.tabBackup")}
            </button>
          ))}
        </div>
      )}
      {tab === "backup" && onImportBackup ? (
        <>
          <p className="text-text-muted">{t("board.import.backupHint")}</p>
          <input
            type="file"
            accept="application/json,.json"
            aria-label={t("board.import.file")}
            disabled={busy}
            onChange={async (e) => {
              const file = e.target.files?.[0];
              e.target.value = "";
              if (!file) return;
              setBusy(true);
              const failure = await onImportBackup(file);
              setBusy(false);
              if (failure) setError(failure);
              else onClose();
            }}
          />
          {error && (
            <p role="alert" className={ui.notice}>
              {error}
            </p>
          )}
          <div className="flex justify-end">
            <button type="button" className={ui.buttonGhost} onClick={onClose}>
              {t("board.mermaid.close")}
            </button>
          </div>
        </>
      ) : (
        <>
          <p className="text-text-muted">{t("board.mermaid.hint")}</p>
          <textarea
            aria-label={t("board.mermaid.source")}
            className={`${ui.input} h-48 font-mono text-xs`}
            placeholder={EXAMPLE}
            value={source}
            maxLength={TECH_LIMITS.mermaidMaxChars}
            spellCheck={false}
            autoFocus
            onChange={(e) => {
              setSource(e.target.value);
              setError(null);
            }}
          />
          {error && (
            <p role="alert" className={ui.notice}>
              {error}
            </p>
          )}
          <div className="flex items-center justify-between gap-2">
            <button type="button" className={ui.buttonGhost} onClick={() => setSource(EXAMPLE)}>
              {t("board.mermaid.example")}
            </button>
            <div className="flex gap-2">
              <button type="button" className={ui.buttonGhost} onClick={onClose}>
                {t("board.mermaid.close")}
              </button>
              <button type="submit" className={ui.button} disabled={!source.trim()}>
                {t("board.mermaid.insert")}
              </button>
            </div>
          </div>
        </>
      )}
    </form>
  );
}
