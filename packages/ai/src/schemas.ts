import { z } from "zod";

/**
 * Antworten der KI als Beschreibung, nicht als Koordinaten: Das Layout übernehmen die Bausteine
 * der Web-App (Draft, Mermaid-Import). Alle Felder sind Pflicht – Structured Outputs verlangen das,
 * leere Listen/Texte sind erlaubt. Längen und Mengen begrenzt hier Zod; an das Modell geht ein
 * bereinigtes JSON-Schema ohne diese Grenzen (siehe json-schema.ts).
 */
const text = z.string().max(300);
const title = z.string().max(120);

const leaf = z.object({ text });
const level2 = z.object({ text, children: z.array(leaf).max(8) });
const level1 = z.object({ text, children: z.array(level2).max(8) });

export const mindmapSpec = z.object({
  kind: z.literal("mindmap"),
  title,
  root: text,
  branches: z.array(level1).min(1).max(8),
});

export const flowchartSpec = z.object({
  kind: z.literal("flowchart"),
  title,
  /** Mermaid-Quelltext (flowchart TD/LR) – wird mit dem Mermaid-Import aus Sprint 4b umgewandelt */
  mermaid: z.string().max(8000),
});

export const kanbanSpec = z.object({
  kind: z.literal("kanban"),
  title,
  columns: z
    .array(z.object({ name: title, cards: z.array(text).max(20) }))
    .min(1)
    .max(8),
});

export const stickiesSpec = z.object({
  kind: z.literal("stickies"),
  title,
  groups: z
    .array(z.object({ title, items: z.array(text).max(20) }))
    .min(1)
    .max(8),
});

export const roadmapSpec = z.object({
  kind: z.literal("roadmap"),
  title,
  phases: z
    .array(z.object({ name: title, items: z.array(text).max(12) }))
    .min(1)
    .max(8),
});

export const boardSpec = z.discriminatedUnion("kind", [
  mindmapSpec,
  flowchartSpec,
  kanbanSpec,
  stickiesSpec,
  roadmapSpec,
]);
export type BoardSpec = z.infer<typeof boardSpec>;
export const BOARD_FORMATS = ["mindmap", "flowchart", "kanban", "stickies", "roadmap"] as const;
export type BoardFormat = (typeof BOARD_FORMATS)[number];

/** Antwort auf „Board erzeugen“ – Wurzel muss ein Objekt sein. */
export const boardResult = z.object({ board: boardSpec });
export type BoardResult = z.infer<typeof boardResult>;

export const clusterResult = z.object({
  groups: z
    .array(z.object({ title, ids: z.array(z.string().max(64)).max(200) }))
    .min(1)
    .max(12),
});
export type ClusterResult = z.infer<typeof clusterResult>;

export const summaryResult = z.object({ title, summary: z.string().max(2000) });
export type SummaryResult = z.infer<typeof summaryResult>;

export const ideasResult = z.object({ ideas: z.array(text).min(1).max(12) });
export type IdeasResult = z.infer<typeof ideasResult>;
