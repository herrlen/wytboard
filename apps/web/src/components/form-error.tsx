"use client";

import { useCallback, useEffect, useRef, useState, type ReactNode } from "react";

interface Props {
  children: ReactNode;
  /**
   * Zählt jeden Fehlversuch hoch. Ein neuer Wert baut die Meldung neu auf: sie erscheint sichtbar
   * neu (Animation nur bei motion-safe) und wird erneut angesagt – auch bei gleichem Text.
   */
  attempt?: number;
  /** Fokus auf die Meldung setzen (Tastatur und Screenreader landen direkt dort) */
  focus?: boolean;
  id?: string;
}

/** Deutlich sichtbare Fehlermeldung eines Formulars: Rahmen, getönte Fläche, Symbol. */
export function FormError({ children, attempt = 0, focus = false, id }: Props) {
  return (
    <FormErrorBox key={attempt} focus={focus} id={id}>
      {children}
    </FormErrorBox>
  );
}

function FormErrorBox({ children, focus, id }: Omit<Props, "attempt">) {
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (focus) ref.current?.focus();
  }, [focus]);
  return (
    <div
      ref={ref}
      id={id}
      role="alert"
      tabIndex={-1}
      className="flex items-start gap-2 rounded-ui border border-danger-border bg-danger-surface px-3 py-2.5 text-sm text-danger focus-visible:outline-2 focus-visible:outline-brand motion-safe:animate-attention"
    >
      <svg
        aria-hidden="true"
        viewBox="0 0 20 20"
        className="mt-0.5 size-4 shrink-0"
        fill="none"
        stroke="currentColor"
        strokeWidth="2"
        strokeLinecap="round"
        strokeLinejoin="round"
      >
        <circle cx="10" cy="10" r="8" />
        <path d="M10 6v5M10 14h.01" />
      </svg>
      <p className="font-medium">{children}</p>
    </div>
  );
}

/**
 * Fehlerzustand eines Formulars mit Versuchszähler für `FormError`: Jeder neue Fehler zählt hoch,
 * damit eine wiederholte, gleichlautende Meldung trotzdem sichtbar neu erscheint.
 */
export function useFormError<T>() {
  const [state, setState] = useState<{ error: T | null; attempt: number }>({
    error: null,
    attempt: 0,
  });
  const setError = useCallback((error: T | null) => {
    setState((prev) => ({ error, attempt: error === null ? prev.attempt : prev.attempt + 1 }));
  }, []);
  return [state.error, setError, state.attempt] as const;
}
