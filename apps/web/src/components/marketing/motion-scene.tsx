"use client";

import { useEffect, useRef, type CSSProperties, type ReactNode } from "react";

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
    const observer = new IntersectionObserver(
      ([entry]) => el.setAttribute("data-play", entry?.isIntersecting ? "true" : "false"),
      { threshold: 0.25 },
    );
    observer.observe(el);
    return () => observer.disconnect();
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
