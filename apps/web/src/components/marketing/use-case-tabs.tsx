"use client";

import { useId, useRef, useState, useSyncExternalStore, type ReactNode } from "react";

interface Tab {
  id: string;
  label: string;
  content: ReactNode;
}

const subscribe = () => () => {};

/**
 * Einsatzbereiche als zugängliche Tabs (Pfeiltasten, Pos1/Ende). Ohne JavaScript – und bis zur
 * Hydrierung – stehen alle Bereiche untereinander, damit nichts verborgen bleibt.
 */
export function UseCaseTabs({ tabs, label }: { tabs: Tab[]; label: string }) {
  const hydrated = useSyncExternalStore(
    subscribe,
    () => true,
    () => false,
  );
  const [active, setActive] = useState(0);
  const base = useId();
  const refs = useRef<(HTMLButtonElement | null)[]>([]);

  const focus = (i: number) => {
    const next = (i + tabs.length) % tabs.length;
    setActive(next);
    refs.current[next]?.focus();
  };

  return (
    <div className="flex flex-col gap-6">
      {hydrated && (
        <div role="tablist" aria-label={label} className="flex flex-wrap gap-2">
          {tabs.map((tab, i) => (
            <button
              key={tab.id}
              ref={(el) => {
                refs.current[i] = el;
              }}
              id={`${base}-tab-${tab.id}`}
              role="tab"
              type="button"
              aria-selected={active === i}
              aria-controls={`${base}-panel-${tab.id}`}
              tabIndex={active === i ? 0 : -1}
              className="rounded-full border border-border px-4 py-1.5 text-sm font-medium hover:bg-surface-muted aria-selected:border-brand aria-selected:bg-brand aria-selected:text-brand-contrast"
              onClick={() => setActive(i)}
              onKeyDown={(e) => {
                if (e.key === "ArrowRight") focus(i + 1);
                else if (e.key === "ArrowLeft") focus(i - 1);
                else if (e.key === "Home") focus(0);
                else if (e.key === "End") focus(tabs.length - 1);
                else return;
                e.preventDefault();
              }}
            >
              {tab.label}
            </button>
          ))}
        </div>
      )}
      {tabs.map((tab, i) => (
        <div
          key={tab.id}
          id={`${base}-panel-${tab.id}`}
          role={hydrated ? "tabpanel" : undefined}
          aria-labelledby={hydrated ? `${base}-tab-${tab.id}` : undefined}
          hidden={hydrated && active !== i}
        >
          {!hydrated && <h3 className="mb-3 text-lg font-semibold">{tab.label}</h3>}
          {tab.content}
        </div>
      ))}
    </div>
  );
}
