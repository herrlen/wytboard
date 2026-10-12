import { Board, isBound, shapeSchema, type Shape } from "@wytboard/canvas";
import { describe, expect, it } from "vitest";
import * as Y from "yjs";
import { looksLikeMermaid, mermaidToShapes, parseMermaid } from "./index.js";
import { layered } from "./layered.js";
import type { Flowchart, Sequence } from "./types.js";

const flow = (src: string): Flowchart => {
  const r = parseMermaid(src);
  if (!r.ok) throw new Error(`${r.error.code} in Zeile ${r.error.line}`);
  return r.diagram as Flowchart;
};
const seq = (src: string): Sequence => {
  const r = parseMermaid(src);
  if (!r.ok) throw new Error(`${r.error.code} in Zeile ${r.error.line}`);
  return r.diagram as Sequence;
};

const overlap = (a: Shape, b: Shape) =>
  a.x < b.x + b.w && b.x < a.x + a.w && a.y < b.y + b.h && b.y < a.y + a.h;

describe("Flowchart lesen", () => {
  it("versteht Richtung, Knotenformen und Beschriftungen", () => {
    const d = flow(`flowchart LR
      A[Start] --> B(Weiter)
      B --> C{Entscheidung?}
      C -->|ja| D((Kreis))
      C -- nein --> E([Stadion])
      E -.-> A
      F[["Unter\\"programm"]] ==> G>Fahne]`);
    expect(d.direction).toBe("LR");
    const shape = Object.fromEntries(d.nodes.map((n) => [n.id, n.shape]));
    expect(shape).toMatchObject({
      A: "rect",
      B: "rect",
      C: "diamond",
      D: "ellipse",
      E: "ellipse",
      G: "rect",
    });
    expect(d.nodes.find((n) => n.id === "C")!.label).toBe("Entscheidung?");
    const edge = (from: string, to: string) => d.edges.find((e) => e.from === from && e.to === to)!;
    expect(edge("C", "D").label).toBe("ja");
    expect(edge("C", "E").label).toBe("nein");
    expect(edge("E", "A").dash).toBe(true);
    expect(edge("F", "G").thick).toBe(true);
    expect(edge("A", "B")).toMatchObject({ endHead: true, startHead: false });
  });

  it("versteht Ketten, & und Linien ohne Spitze", () => {
    const d = flow(`graph TD
      A --> B --> C
      A & B --- D & E`);
    expect(d.direction).toBe("TD");
    expect(d.edges.filter((e) => e.from === "A" || e.from === "B")).toHaveLength(6);
    expect(d.edges.find((e) => e.to === "D")!.endHead).toBe(false);
  });

  it("übernimmt Subgraphen und übergeht Styles", () => {
    const r = parseMermaid(`flowchart TB
      %% Kommentar
      subgraph backend [Server]
        api[API] --> db[(Datenbank)]
      end
      web --> api
      classDef rot fill:#f00
      class web rot
      style api stroke-width:4px`);
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    const d = r.diagram as Flowchart;
    expect(d.subgraphs).toEqual([{ id: "backend", title: "Server", nodes: ["api", "db"] }]);
    expect(r.ignored).toBe(3);
  });

  it("macht <br> zu Zeilenumbrüchen", () => {
    expect(flow('graph TD\nA["Zeile 1<br/>Zeile 2"]').nodes[0]!.label).toBe("Zeile 1\nZeile 2");
  });

  it("meldet Fehler mit Zeile", () => {
    expect(parseMermaid("")).toMatchObject({ ok: false, error: { code: "empty" } });
    expect(parseMermaid("pie\n  A: 1")).toMatchObject({
      ok: false,
      error: { code: "unknownType", line: 1 },
    });
    expect(parseMermaid("graph TD\nA --> B\nA[kaputt --> C")).toMatchObject({
      ok: false,
      error: { code: "syntax", line: 3 },
    });
    expect(parseMermaid("graph TD\nsubgraph X\nA")).toMatchObject({
      ok: false,
      error: { code: "unclosed" },
    });
    const many = `graph TD\n${Array.from({ length: 400 }, (_, i) => `n${i}`).join("\n")}`;
    expect(parseMermaid(many)).toMatchObject({ ok: false, error: { code: "tooMany" } });
  });
});

describe("Sequenzdiagramm lesen", () => {
  it("versteht Teilnehmer, Nachrichten, Notizen und Blöcke", () => {
    const d = seq(`sequenceDiagram
      autonumber
      actor U as Nutzer
      participant W as Web-App
      U->>W: Anmelden
      W-->>U: Link per Mail
      Note right of W: prüft Token
      loop jede Minute
        W->>API: Ping
      end
      alt ok
        API-->>W: 200
      else Fehler
        API--xW: 500
      end`);
    expect(d.participants.map((p) => [p.id, p.label, p.actor])).toEqual([
      ["U", "Nutzer", true],
      ["W", "Web-App", false],
      ["API", "API", false],
    ]);
    const messages = d.items.filter((i) => i.kind === "message");
    expect(messages).toHaveLength(5);
    expect(messages[1]).toMatchObject({
      from: "W",
      to: "U",
      dash: true,
      head: "arrow",
      text: "Link per Mail",
    });
    expect(messages[4]).toMatchObject({ head: "cross" });
    expect(
      d.items.filter((i) => i.kind === "blockStart").map((i) => i.kind === "blockStart" && i.block),
    ).toEqual(["loop", "alt"]);
  });

  it("meldet ein fehlendes end", () => {
    expect(parseMermaid("sequenceDiagram\nloop x\nA->>B: hi")).toMatchObject({
      ok: false,
      error: { code: "unclosed" },
    });
  });
});

describe("Ebenen-Layout", () => {
  const nodes = ["a", "b", "c", "d", "e"].map((id) => ({ id, w: 100, h: 40 }));
  const edges = [
    { from: "a", to: "b" },
    { from: "a", to: "c" },
    { from: "b", to: "d" },
    { from: "c", to: "d" },
    { from: "d", to: "a" }, // Zyklus
    { from: "a", to: "e" },
  ];

  it("setzt Ebenen von oben nach unten und überlappt nicht", () => {
    const pos = layered(nodes, edges, "TD");
    expect(pos.get("a")!.y).toBeLessThan(pos.get("b")!.y);
    expect(pos.get("b")!.y).toBe(pos.get("c")!.y);
    expect(pos.get("d")!.y).toBeGreaterThan(pos.get("b")!.y);
    const boxes = nodes.map((n) => ({ ...n, ...pos.get(n.id)! }));
    for (let i = 0; i < boxes.length; i++)
      for (let j = i + 1; j < boxes.length; j++) {
        const [p, q] = [boxes[i]!, boxes[j]!];
        expect(p.x < q.x + q.w && q.x < p.x + p.w && p.y < q.y + q.h && q.y < p.y + p.h).toBe(
          false,
        );
      }
  });

  it("dreht und spiegelt für LR, BT und RL", () => {
    expect(layered(nodes, edges, "LR").get("b")!.x).toBeGreaterThan(
      layered(nodes, edges, "LR").get("a")!.x,
    );
    expect(layered(nodes, edges, "BT").get("b")!.y).toBeLessThan(
      layered(nodes, edges, "BT").get("a")!.y,
    );
    expect(layered(nodes, edges, "RL").get("b")!.x).toBeLessThan(
      layered(nodes, edges, "RL").get("a")!.x,
    );
  });
});

describe("Formen", () => {
  it("Flowchart: gültige Formen, Pfeile an Knoten, Frames um Subgraphen, ohne Überlappung", () => {
    const r = mermaidToShapes(`flowchart TD
      subgraph S [Prüfung]
        B{OK?}
      end
      A[Start] --> B
      B -->|ja| C[Fertig]
      B -->|nein| A`);
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    for (const s of r.shapes) expect(shapeSchema.safeParse(s).success, s.type).toBe(true);
    const nodes = r.shapes.filter((s) => s.type === "rect" || s.type === "diamond");
    expect(nodes.map((n) => n.type).sort()).toEqual(["diamond", "rect", "rect"]);
    for (let i = 0; i < nodes.length; i++)
      for (let j = i + 1; j < nodes.length; j++) expect(overlap(nodes[i]!, nodes[j]!)).toBe(false);
    const frame = r.shapes.find((s) => s.type === "frame")!;
    expect(r.shapes.find((s) => s.type === "diamond")!.parentId).toBe(frame.id);
    const arrows = r.shapes.filter((s) => s.type === "connector");
    expect(arrows).toHaveLength(3);
    for (const a of arrows)
      expect(a.type === "connector" && isBound(a.start) && isBound(a.end)).toBe(true);
    expect(arrows.map((a) => a.type === "connector" && a.label).filter(Boolean)).toEqual([
      "ja",
      "nein",
    ]);
  });

  it("Sequenz: Kästen oben, Lebenslinien gestrichelt, Nachrichten waagerecht", () => {
    const r = mermaidToShapes(`sequenceDiagram
      A->>B: Hallo
      B-->>A: Hi
      A->>A: Denken
      loop immer
        A->>B: Noch mal
      end`);
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    for (const s of r.shapes) expect(shapeSchema.safeParse(s).success, s.type).toBe(true);
    const lines = r.shapes.filter((s) => s.type === "connector");
    const lifelines = lines.filter((c) => c.type === "connector" && isBound(c.start));
    expect(lifelines).toHaveLength(2);
    expect(lifelines.every((c) => c.type === "connector" && c.dash)).toBe(true);
    const hi = lines.find((c) => c.type === "connector" && c.label === "Hi")!;
    expect(
      hi.type === "connector" && !isBound(hi.start) && !isBound(hi.end) && hi.start.y === hi.end.y,
    ).toBe(true);
    expect(r.shapes.some((s) => s.type === "frame" && s.name === "loop: immer")).toBe(true);
  });

  it("lässt sich in ein Board einfügen", () => {
    const r = mermaidToShapes("graph LR\nA --> B --> C");
    if (!r.ok) throw new Error("Parser");
    const board = new Board(new Y.Doc());
    const ids = board.insertShapes(r.shapes);
    expect(ids).toHaveLength(5);
    expect(board.store.size).toBe(5);
  });

  it("erkennt Mermaid-Text", () => {
    expect(looksLikeMermaid("%% Kommentar\nflowchart TD\nA-->B")).toBe(true);
    expect(looksLikeMermaid("sequenceDiagram\nA->>B: x")).toBe(true);
    expect(looksLikeMermaid("Einkaufsliste\nMilch")).toBe(false);
  });
});
