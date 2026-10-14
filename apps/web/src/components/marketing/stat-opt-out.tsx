"use client";

import { useSyncExternalStore } from "react";
import { STAT_OPT_OUT_KEY, statOptedOut } from "./analytics";

type Texts = { label: string; on: string; off: string };

const listeners = new Set<() => void>();
function subscribe(listener: () => void) {
  listeners.add(listener);
  window.addEventListener("storage", listener);
  return () => {
    listeners.delete(listener);
    window.removeEventListener("storage", listener);
  };
}

/**
 * Widerspruch gegen die Statistik (Datenschutz). Matomos eigenes Opt-out braucht ein Cookie,
 * daher ein Eintrag im Browser-Speicher: Gesetzt lädt der Statistik-Baustein gar nicht erst.
 */
export function StatOptOut({ texts }: { texts: Texts }) {
  // null = noch nicht im Browser (Server-Rendering)
  const optedOut = useSyncExternalStore<boolean | null>(subscribe, statOptedOut, () => null);

  const toggle = (measure: boolean) => {
    try {
      if (measure) window.localStorage.removeItem(STAT_OPT_OUT_KEY);
      else window.localStorage.setItem(STAT_OPT_OUT_KEY, "1");
    } catch {
      return;
    }
    listeners.forEach((listener) => listener());
  };

  return (
    <div className="mb-3 rounded-ui border border-border bg-surface-muted p-4">
      <label className="flex items-start gap-3">
        <input
          type="checkbox"
          className="mt-1 size-4 accent-brand"
          checked={optedOut === false}
          disabled={optedOut === null}
          onChange={(event) => toggle(event.target.checked)}
        />
        <span>{texts.label}</span>
      </label>
      <p className="mt-2 mb-0 text-sm text-text-muted" aria-live="polite">
        {optedOut === null ? " " : optedOut ? texts.off : texts.on}
      </p>
    </div>
  );
}
