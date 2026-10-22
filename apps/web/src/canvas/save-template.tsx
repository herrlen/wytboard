"use client";

import { TECH_LIMITS } from "@wytboard/shared";
import { useEffect, useState } from "react";
import type { SaveTemplateResult } from "@/app/(app)/app/b/[id]/actions";
import { ui } from "@/components/ui";
import { useT } from "@/i18n/client";

type Failure = Extract<SaveTemplateResult, { ok: false }>["reason"];

interface Props {
  title: string;
  onSave: (title: string) => Promise<SaveTemplateResult>;
  onClose: () => void;
}

/** Kleines Popover: aktuellen Stand als eigene Vorlage des Workspaces speichern. */
export function SaveTemplate({ title, onSave, onClose }: Props) {
  const t = useT();
  const [name, setName] = useState(title);
  const [state, setState] = useState<"idle" | "saving" | "saved" | Failure>("idle");

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && onClose();
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onClose]);

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    setState("saving");
    const result = await onSave(name.trim());
    setState(result.ok ? "saved" : result.reason);
  };

  return (
    <form
      onSubmit={submit}
      aria-labelledby="save-template-title"
      className={`${ui.card} absolute top-full right-2 z-30 md:right-0 mt-2 flex w-80 max-w-[calc(100vw-1rem)] flex-col gap-3 p-4 text-sm`}
    >
      <h2 id="save-template-title" className="font-medium">
        {t("board.template.title")}
      </h2>
      <p className="text-text-muted">{t("board.template.hint")}</p>
      <input
        aria-label={t("board.template.name")}
        className={ui.input}
        value={name}
        required
        maxLength={TECH_LIMITS.boardTitleMaxLength}
        onChange={(e) => setName(e.target.value)}
      />
      {state !== "idle" && state !== "saving" && (
        <p role={state === "saved" ? "status" : "alert"} className={ui.notice}>
          {t(`board.template.${state}`)}
        </p>
      )}
      <div className="flex justify-end gap-2">
        <button type="button" className={ui.buttonGhost} onClick={onClose}>
          {t("board.template.close")}
        </button>
        <button type="submit" className={ui.button} disabled={state === "saving" || !name.trim()}>
          {t("board.template.save")}
        </button>
      </div>
    </form>
  );
}
