import { Board, createBoardDoc, shapeSchema, type Shape } from "@wytboard/canvas";
import type { BoardSpec } from "@wytboard/ai";
import { describe, expect, it } from "vitest";
import { boardSpecToShapes, ideasToShapes, summaryToShapes } from "./ai-shapes";

const specs: BoardSpec[] = [
  {
    kind: "mindmap",
    title: "Urlaub",
    root: "Urlaub",
    branches: [
      { text: "Ziele", children: [{ text: "Meer", children: [{ text: "Ostsee" }] }] },
      { text: "Budget", children: [] },
    ],
  },
  {
    kind: "flowchart",
    title: "Ablauf",
    mermaid: "flowchart TD\nA[Start] --> B{OK?}\nB -->|ja| C[Ende]",
  },
  {
    kind: "kanban",
    title: "Sprint",
    columns: [
      { name: "To Do", cards: ["A", "B"] },
      { name: "Erledigt", cards: [] },
    ],
  },
  {
    kind: "stickies",
    title: "Retro",
    groups: [
      { title: "Gut", items: ["Tempo"] },
      { title: "Schlecht", items: ["Meetings", "Bugs", "Lärm"] },
    ],
  },
  {
    kind: "roadmap",
    title: "Kampagnen-Roadmap Q1",
    phases: [
      { name: "Januar", items: ["Zielgruppe", "Budget"] },
      { name: "Februar", items: ["Konzept"] },
      { name: "März", items: ["Start", "Auswertung", "Bericht"] },
    ],
  },
];

const overlaps = (shapes: Shape[], types: Shape["type"][]) => {
  const list = shapes.filter((s) => types.includes(s.type));
  for (let i = 0; i < list.length; i++)
    for (let j = i + 1; j < list.length; j++) {
      const [a, b] = [list[i]!, list[j]!];
      if (a.x < b.x + b.w && b.x < a.x + a.w && a.y < b.y + b.h && b.y < a.y + a.h) return true;
    }
  return false;
};

describe("KI-Beschreibung → Formen", () => {
  it.each(specs.map((s) => [s.kind, s] as const))(
    "%s ergibt gültige Formen ohne Überlappung",
    (_, spec) => {
      const shapes = boardSpecToShapes(spec)!;
      expect(shapes.length).toBeGreaterThan(0);
      for (const s of shapes) expect(shapeSchema.safeParse(s).success, `${s.type}`).toBe(true);
      expect(overlaps(shapes, ["sticky", "rect", "diamond", "ellipse"])).toBe(false);
      expect(overlaps(shapes, ["frame"])).toBe(false);
      // Lässt sich einfügen, Verweise bleiben erhalten
      const board = new Board(createBoardDoc());
      board.insertShapes(shapes);
      expect(board.store.size).toBe(shapes.length);
    },
  );

  it("Roadmap: eine Spalte je Phase, Einträge als Stickies in ihrer Phase", () => {
    const shapes = boardSpecToShapes(specs[4]!)!;
    const frames = shapes.filter((s) => s.type === "frame");
    expect(frames.map((f) => f.type === "frame" && f.name)).toEqual(["Januar", "Februar", "März"]);
    expect(new Set(frames.map((f) => f.y)).size).toBe(1);
    const march = shapes.filter((s) => s.type === "sticky" && s.parentId === frames[2]!.id);
    expect(march).toHaveLength(3);
    expect(shapes.some((s) => s.type === "text" && s.text === "Kampagnen-Roadmap Q1")).toBe(true);
  });

  it("Flowchart mit kaputtem Mermaid-Text ergibt null", () => {
    expect(
      boardSpecToShapes({ kind: "flowchart", title: "x", mermaid: "kein mermaid" }),
    ).toBeNull();
  });

  it("Mindmap behält die dritte Ebene", () => {
    const shapes = boardSpecToShapes(specs[0]!)!;
    expect(shapes.some((s) => s.type === "rect" && s.text === "Ostsee")).toBe(true);
  });

  it("Zusammenfassung und Ideen", () => {
    const summary = summaryToShapes({ title: "Kurz", summary: "• eins\n• zwei" });
    expect(summary.map((s) => s.type)).toEqual(["frame", "text"]);
    expect(summary[1]!.parentId).toBe(summary[0]!.id);
    const ideas = ideasToShapes(["a", "b", "c", "d"], "pink");
    expect(ideas.every((s) => s.type === "sticky" && s.color === "pink")).toBe(true);
    expect(overlaps(ideas, ["sticky"])).toBe(false);
  });
});
