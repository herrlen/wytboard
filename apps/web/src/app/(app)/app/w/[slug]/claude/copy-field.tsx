"use client";

import { useState } from "react";
import { ui } from "@/components/ui";
import { useT } from "@/i18n/client";

/** Text zum Kopieren (Adresse, Befehl, Token): markierbar, per Knopf in die Zwischenablage. */
export function CopyField({ id, label, value }: { id: string; label: string; value: string }) {
  const t = useT();
  const [copied, setCopied] = useState(false);
  return (
    <div className="flex flex-col gap-1">
      <label htmlFor={id} className={ui.label}>
        {label}
      </label>
      <div className="flex gap-2">
        <input
          id={id}
          readOnly
          value={value}
          onFocus={(e) => e.currentTarget.select()}
          className={`${ui.input} font-mono text-sm`}
        />
        <button
          type="button"
          className={ui.buttonSecondary}
          onClick={async () => {
            await navigator.clipboard?.writeText(value).catch(() => {});
            setCopied(true);
          }}
        >
          {copied ? t("claude.copied") : t("claude.copy")}
        </button>
      </div>
    </div>
  );
}
