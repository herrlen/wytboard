import type { Shape } from "@wytboard/canvas";
import { parseMermaid } from "./parse.js";
import { diagramToShapes, type Measure } from "./shapes.js";
import type { ParseError } from "./types.js";

export { cleanText, parseMermaid } from "./parse.js";
export { diagramToShapes, type Measure } from "./shapes.js";
export { layered } from "./layered.js";
export type * from "./types.js";

/** Sieht der Text wie Mermaid aus (z. B. beim Einfügen aus der Zwischenablage)? */
export function looksLikeMermaid(text: string): boolean {
  const first = text
    .replace(/^\s*---\n[\s\S]*?\n---\s*\n/, "")
    .split(/\r?\n/)
    .map((l) => l.replace(/%%.*$/, "").trim())
    .find(Boolean);
  return !!first && /^(flowchart|graph|sequenceDiagram)\b/i.test(first);
}

/** Mermaid-Text direkt in Formen (für Import-Dialog und Einfügen). */
export function mermaidToShapes(
  src: string,
  measure?: Measure,
): { ok: true; shapes: Shape[]; ignored: number } | { ok: false; error: ParseError } {
  const parsed = parseMermaid(src);
  if (!parsed.ok) return parsed;
  return { ok: true, shapes: diagramToShapes(parsed.diagram, measure), ignored: parsed.ignored };
}
