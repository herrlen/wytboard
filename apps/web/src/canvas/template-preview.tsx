"use client";

import { renderShapesPreview } from "@wytboard/canvas";
import { findTemplate } from "@wytboard/templates";
import { useEffect, useRef } from "react";
import { readCanvasTheme } from "./theme";

interface Props {
  slug: string;
  width: number;
  height: number;
  className?: string;
}

/**
 * Vorschau einer Startvorlage – gezeichnet von der Engine, Farben aus den Design-Tokens.
 * `width`/`height` bestimmen das Seitenverhältnis; die Darstellungsgröße kommt aus dem CSS.
 */
export function TemplatePreview({ slug, width, height, className }: Props) {
  const ref = useRef<HTMLCanvasElement>(null);

  useEffect(() => {
    const canvas = ref.current;
    const template = findTemplate(slug);
    if (!canvas || !template) return;
    const draw = () =>
      renderShapesPreview(
        canvas,
        template.build(),
        readCanvasTheme(),
        width,
        height,
        window.devicePixelRatio || 1,
      );
    draw();
    const dark = window.matchMedia("(prefers-color-scheme: dark)");
    dark.addEventListener("change", draw);
    return () => dark.removeEventListener("change", draw);
  }, [slug, width, height]);

  return <canvas ref={ref} aria-hidden className={className} data-template-preview={slug} />;
}
