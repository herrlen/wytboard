"use client";

import { useEffect, useRef, type CSSProperties, type ReactNode } from "react";

/**
 * Alle Szenen der Seite warten gemeinsam auf den Start: erste Interaktion (Zeigen, Scrollen,
 * Tippen) oder vier Sekunden nach dem Laden. So ist der erste Eindruck sofort vollständig und
 * ruhig – und die Seite gilt beim Laden als „fertig“ (Speed Index).
 */
const START_DELAY_MS = 4000;
let started = false;
const waiting = new Set<() => void>();

function startAll() {
  if (started) return;
  started = true;
  for (const fn of waiting) fn();
  waiting.clear();
}

function whenStarted(fn: () => void): () => void {
  if (started) {
    fn();
    return () => {};
  }
  waiting.add(fn);
  if (waiting.size === 1) {
    const events = ["pointermove", "pointerdown", "scroll", "keydown", "touchstart"] as const;
    const onEvent = () => {
      events.forEach((e) => window.removeEventListener(e, onEvent));
      startAll();
    };
    events.forEach((e) => window.addEventListener(e, onEvent, { passive: true, once: true }));
    window.setTimeout(onEvent, START_DELAY_MS);
  }
  return () => waiting.delete(fn);
}

/**
 * Startet die Animationen einer Szene erst, wenn sie im Bild ist, und hält sie außerhalb an
 * (`data-play`). Ohne JavaScript bleibt der statische Endzustand stehen. `cycle` = Dauer eines
 * Durchlaufs.
 */
export function MotionScene({
  children,
  className = "",
  cycle = "12s",
  style,
}: {
  children: ReactNode;
  className?: string;
  cycle?: string;
  style?: CSSProperties;
}) {
  const ref = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const el = ref.current;
    if (!el || typeof IntersectionObserver === "undefined") return;
    let observer: IntersectionObserver | null = null;
    const cancel = whenStarted(() => {
      observer = new IntersectionObserver(
        ([entry]) => el.setAttribute("data-play", entry?.isIntersecting ? "true" : "false"),
        { threshold: 0.25 },
      );
      observer.observe(el);
    });
    return () => {
      cancel();
      observer?.disconnect();
    };
  }, []);

  return (
    <div
      ref={ref}
      aria-hidden="true"
      data-play="false"
      className={className}
      style={{ ...style, ["--wb-cycle" as string]: cycle }}
    >
      {children}
    </div>
  );
}
