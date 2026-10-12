import type { Shape } from "@wytboard/canvas";
import { below, Draft, GAP, INSET, STICKY } from "./draft.js";

export const TEMPLATE_CATEGORIES = [
  "brainstorming",
  "agile",
  "strategy",
  "planning",
  "ux",
  "diagrams",
] as const;
export type TemplateCategory = (typeof TEMPLATE_CATEGORIES)[number];

export interface TemplateMeta {
  /** Stabile Kennung (URL, Tests) */
  slug: string;
  name: string;
  description: string;
  category: TemplateCategory;
}

export interface Template extends TemplateMeta {
  /** Formen der Vorlage mit lokalen IDs – einfügen über Board.insertShapes */
  build(): Shape[];
}

function template(meta: TemplateMeta, build: (d: Draft) => void): Template {
  return {
    ...meta,
    build() {
      const d = new Draft();
      build(d);
      return d.build();
    },
  };
}

/**
 * Überschrift und Hinweis über einer Vorlage. Mit Abstand zu den Frames: Frame-Titel stehen
 * über dem Frame und sind in kleinen Vorschaubildern verhältnismäßig groß.
 */
function heading(d: Draft, title: string, hint: string, w = 1200) {
  d.text(0, -300, title, { size: 40, w });
  d.text(0, -240, hint, { size: 18, w });
}

const brainstorming = template(
  {
    slug: "brainstorming",
    name: "Brainstorming",
    description: "Ideen sammeln, clustern und die besten auswählen.",
    category: "brainstorming",
  },
  (d) => {
    heading(
      d,
      "Brainstorming",
      "Thema in die Mitte, dann 10 Minuten lang alle Ideen auf Stickies.",
    );
    d.box({ x: 0, y: 0, w: 2400, h: 120 }, "Unser Thema: …", { fill: "yellow", size: 32 });
    const [ideas, clusters, next] = d.columns(
      { x: 0, y: 200 },
      ["Ideen", "Cluster & Favoriten", "Nächste Schritte"],
      760,
      760,
    );
    d.stickies(ideas!, ["Idee 1", "Idee 2", "Idee 3", "Je verrückter, desto besser"], "yellow");
    d.stickies(clusters!, ["Gruppe A", "Gruppe B", "Favorit (Punkte vergeben)"], "pink");
    d.stickies(next!, ["Wer?", "Was?", "Bis wann?"], "green");
  },
);

const retro = template(
  {
    slug: "retro",
    name: "Retrospektive",
    description: "Was lief gut, was verbessern wir, welche Maßnahmen nehmen wir mit?",
    category: "agile",
  },
  (d) => {
    heading(
      d,
      "Retrospektive",
      "5 Minuten still schreiben, dann reihum vorstellen und Maßnahmen festlegen.",
    );
    const cols = d.columns(
      { x: 0, y: 0 },
      ["Was lief gut?", "Was können wir verbessern?", "Maßnahmen"],
      740,
      900,
    );
    d.stickies(cols[0]!, ["Beispiel: Gute Abstimmung im Team"], "green");
    d.stickies(cols[1]!, ["Beispiel: Zu viele Meetings"], "pink");
    d.stickies(cols[2]!, ["Maßnahme + verantwortliche Person"], "blue");
  },
);

const kanban = template(
  {
    slug: "kanban",
    name: "Kanban",
    description: "Aufgaben von „Backlog“ bis „Erledigt“ sichtbar machen.",
    category: "agile",
  },
  (d) => {
    heading(
      d,
      "Kanban-Board",
      "Karten von links nach rechts ziehen. Höchstens 3 Karten gleichzeitig „In Arbeit“.",
    );
    const cols = d.columns(
      { x: 0, y: 0 },
      ["Backlog", "To Do", "In Arbeit", "Erledigt"],
      420,
      1000,
    );
    d.stickies(cols[0]!, ["Aufgabe 4", "Aufgabe 5", "Aufgabe 6"], "yellow", 180);
    d.stickies(cols[1]!, ["Aufgabe 3"], "yellow", 180);
    d.stickies(cols[2]!, ["Aufgabe 2"], "orange", 180);
    d.stickies(cols[3]!, ["Aufgabe 1"], "green", 180);
  },
);

const userJourney = template(
  {
    slug: "user-journey",
    name: "User Journey",
    description: "Schritte, Gedanken und Gefühle einer Person entlang ihres Wegs.",
    category: "ux",
  },
  (d) => {
    heading(
      d,
      "User Journey",
      "Pro Phase: Was tut die Person, was denkt und fühlt sie, wo liegen Chancen?",
      1800,
    );
    const phases = ["Aufmerksamkeit", "Recherche", "Entscheidung", "Nutzung", "Empfehlung"];
    const rows = ["Aktionen", "Gedanken", "Gefühle", "Chancen"];
    const colors = ["yellow", "blue", "pink", "green"] as const;
    const colW = STICKY + GAP * 2;
    d.frame(
      { x: 0, y: 0, w: 220 + phases.length * colW + INSET, h: 100 + rows.length * colW },
      "User Journey",
    );
    phases.forEach((p, i) => d.text(220 + i * colW, 30, p, { size: 22, w: colW - GAP }));
    rows.forEach((r, j) => {
      d.text(INSET, 100 + j * colW + STICKY / 2 - 16, r, { size: 22, w: 180 });
      phases.forEach((_, i) => d.sticky(220 + i * colW, 100 + j * colW, "", colors[j]));
    });
  },
);

const customerJourney = template(
  {
    slug: "customer-journey-map",
    name: "Customer Journey Map",
    description: "Touchpoints, Ziele und Schmerzpunkte von Kund:innen pro Phase.",
    category: "ux",
  },
  (d) => {
    heading(
      d,
      "Customer Journey Map",
      "Eine Zeile pro Perspektive, eine Spalte pro Phase. Schmerzpunkte rot markieren.",
      1800,
    );
    const phases = ["Bedarf", "Suche", "Kauf", "Lieferung", "Service", "Bindung"];
    const rows = ["Touchpoints", "Ziele der Kund:innen", "Schmerzpunkte", "Ideen"];
    const colors = ["blue", "yellow", "pink", "green"] as const;
    const colW = STICKY + GAP * 2;
    d.frame(
      { x: 0, y: 0, w: 260 + phases.length * colW + INSET, h: 100 + rows.length * colW },
      "Customer Journey",
    );
    phases.forEach((p, i) =>
      d.box({ x: 260 + i * colW, y: 24, w: STICKY, h: 52 }, p, { fill: "violet" }),
    );
    rows.forEach((r, j) => {
      d.text(INSET, 100 + j * colW + STICKY / 2 - 16, r, { size: 20, w: 210 });
      phases.forEach((_, i) => d.sticky(260 + i * colW, 100 + j * colW, "", colors[j]));
    });
  },
);

const mindmap = template(
  {
    slug: "mindmap",
    name: "Mindmap",
    description: "Ein Thema in der Mitte, Äste mit Unterpunkten drumherum.",
    category: "brainstorming",
  },
  (d) => {
    heading(d, "Mindmap", "Zentrales Thema in die Mitte, Äste mit Pfeilen verbinden.");
    const center = d.box({ x: 600, y: 400, w: 280, h: 140 }, "Zentrales Thema", {
      shape: "ellipse",
      fill: "yellow",
      size: 24,
    });
    const branches = [
      { x: 100, y: 100, text: "Ast 1", color: "blue" as const },
      { x: 1100, y: 100, text: "Ast 2", color: "green" as const },
      { x: 100, y: 760, text: "Ast 3", color: "pink" as const },
      { x: 1100, y: 760, text: "Ast 4", color: "violet" as const },
    ];
    for (const b of branches) {
      const id = d.box({ x: b.x, y: b.y, w: 240, h: 90 }, b.text, { fill: b.color, size: 20 });
      d.arrow(center, id);
      const sub = d.sticky(b.x + (b.x < 600 ? -200 : 300), b.y - 40, "Unterpunkt", b.color, 140);
      d.arrow(id, sub);
    }
  },
);

const flowchart = template(
  {
    slug: "flowchart",
    name: "Flussdiagramm",
    description: "Abläufe mit Start, Schritten, Entscheidungen und Ende darstellen.",
    category: "diagrams",
  },
  (d) => {
    heading(d, "Flussdiagramm", "Formen per Doppelklick beschriften, mit L neue Pfeile ziehen.");
    const start = d.box({ x: 400, y: 0, w: 200, h: 80 }, "Start", {
      shape: "ellipse",
      fill: "green",
    });
    const step = d.box({ x: 375, y: 160, w: 250, h: 100 }, "Schritt 1");
    const decision = d.box({ x: 375, y: 340, w: 250, h: 120 }, "Entscheidung?", { fill: "yellow" });
    const yes = d.box({ x: 50, y: 540, w: 250, h: 100 }, "Ja: Schritt 2a");
    const no = d.box({ x: 700, y: 540, w: 250, h: 100 }, "Nein: Schritt 2b");
    const end = d.box({ x: 400, y: 740, w: 200, h: 80 }, "Ende", {
      shape: "ellipse",
      fill: "pink",
    });
    d.arrow(start, step);
    d.arrow(step, decision);
    d.arrow(decision, yes);
    d.arrow(decision, no);
    d.arrow(yes, end);
    d.arrow(no, end);
  },
);

const swot = template(
  {
    slug: "swot",
    name: "SWOT-Analyse",
    description: "Stärken, Schwächen, Chancen und Risiken auf einen Blick.",
    category: "strategy",
  },
  (d) => {
    heading(d, "SWOT-Analyse", "Intern: Stärken und Schwächen. Extern: Chancen und Risiken.");
    const cells = d.grid(
      { x: 0, y: 0 },
      ["Stärken (intern)", "Schwächen (intern)", "Chancen (extern)", "Risiken (extern)"],
      2,
      720,
      560,
    );
    const colors = ["green", "orange", "blue", "pink"] as const;
    cells.forEach((c, i) => d.stickies(c, ["…"], colors[i]));
  },
);

const leanCanvas = template(
  {
    slug: "lean-canvas",
    name: "Lean Canvas",
    description: "Geschäftsidee auf einer Seite: Problem, Lösung, Kunden, Zahlen.",
    category: "strategy",
  },
  (d) => {
    heading(
      d,
      "Lean Canvas",
      "Mit „Problem“ und „Kundensegmente“ anfangen, dann von links nach rechts.",
    );
    const w = 400;
    const h = 600;
    const half = (h - GAP * 2) / 2;
    const col = (i: number) => i * (w + GAP * 2);
    const cells: [string, number, number, number, number][] = [
      ["Problem", col(0), 0, w, h],
      ["Lösung", col(1), 0, w, half],
      ["Kennzahlen", col(1), half + GAP * 2, w, half],
      ["Alleinstellungsmerkmal", col(2), 0, w, h],
      ["Unfairer Vorteil", col(3), 0, w, half],
      ["Kanäle", col(3), half + GAP * 2, w, half],
      ["Kundensegmente", col(4), 0, w, h],
      ["Kostenstruktur", 0, h + GAP * 2, col(2) + w / 2, 320],
      [
        "Einnahmequellen",
        col(2) + w / 2 + GAP * 2,
        h + GAP * 2,
        col(4) + w - col(2) - w / 2 - GAP * 2,
        320,
      ],
    ];
    for (const [name, x, y, cw, ch] of cells) {
      const r = { x, y, w: cw, h: ch };
      d.frame(r, name);
      d.stickies(r, ["…"], "yellow", 140);
    }
  },
);

const businessModelCanvas = template(
  {
    slug: "business-model-canvas",
    name: "Business Model Canvas",
    description: "Die neun Bausteine eines Geschäftsmodells.",
    category: "strategy",
  },
  (d) => {
    heading(
      d,
      "Business Model Canvas",
      "Rechts beginnen: Kundensegmente und Wertangebote, dann nach links.",
    );
    const w = 400;
    const h = 640;
    const half = (h - GAP * 2) / 2;
    const col = (i: number) => i * (w + GAP * 2);
    const cells: [string, number, number, number, number][] = [
      ["Schlüsselpartner", col(0), 0, w, h],
      ["Schlüsselaktivitäten", col(1), 0, w, half],
      ["Schlüsselressourcen", col(1), half + GAP * 2, w, half],
      ["Wertangebote", col(2), 0, w, h],
      ["Kundenbeziehungen", col(3), 0, w, half],
      ["Kanäle", col(3), half + GAP * 2, w, half],
      ["Kundensegmente", col(4), 0, w, h],
      ["Kostenstruktur", 0, h + GAP * 2, col(2) + w / 2, 320],
      [
        "Einnahmequellen",
        col(2) + w / 2 + GAP * 2,
        h + GAP * 2,
        col(4) + w - col(2) - w / 2 - GAP * 2,
        320,
      ],
    ];
    const colors = [
      "blue",
      "green",
      "green",
      "yellow",
      "pink",
      "pink",
      "orange",
      "violet",
      "violet",
    ] as const;
    cells.forEach(([name, x, y, cw, ch], i) => {
      const r = { x, y, w: cw, h: ch };
      d.frame(r, name);
      d.stickies(r, ["…"], colors[i], 140);
    });
  },
);

const roadmap = template(
  {
    slug: "roadmap",
    name: "Roadmap",
    description: "Vorhaben pro Quartal und Bereich planen.",
    category: "planning",
  },
  (d) => {
    heading(
      d,
      "Roadmap",
      "Eine Zeile pro Bereich, eine Spalte pro Quartal. Stickies frei verschieben.",
      1800,
    );
    const quarters = ["Q1", "Q2", "Q3", "Q4"];
    const lanes = ["Produkt", "Marketing", "Vertrieb"];
    const colors = ["blue", "pink", "green"] as const;
    const colW = 2 * STICKY + GAP * 3;
    const rowH = STICKY + GAP * 2;
    quarters.forEach((q, i) =>
      d.frame({ x: 200 + i * (colW + GAP), y: 0, w: colW, h: 60 + lanes.length * rowH }, q),
    );
    lanes.forEach((l, j) => {
      d.text(0, 60 + j * rowH + STICKY / 2 - 16, l, { size: 22, w: 180 });
      quarters.forEach((_, i) => {
        if ((i + j) % 2 === 0)
          d.sticky(200 + i * (colW + GAP) + GAP, 60 + j * rowH, "Vorhaben", colors[j]);
      });
    });
  },
);

const orgChart = template(
  {
    slug: "org-chart",
    name: "Organigramm",
    description: "Teams und Verantwortlichkeiten als Baum.",
    category: "diagrams",
  },
  (d) => {
    heading(d, "Organigramm", "Kästen per Doppelklick beschriften, mit Strg+D duplizieren.");
    const box = (x: number, y: number, text: string, fill: "violet" | "blue" | "fill") =>
      d.box({ x, y, w: 240, h: 90 }, text, { fill });
    const ceo = box(560, 0, "Geschäftsführung\nName", "violet");
    const heads = [0, 560, 1120].map((x, i) =>
      box(x, 200, ["Marketing", "Produkt", "Vertrieb"][i]! + "\nLeitung", "blue"),
    );
    heads.forEach((h) => d.arrow(ceo, h));
    heads.forEach((h, i) => {
      const x = i * 560;
      d.arrow(h, box(x - 130, 400, "Rolle\nName", "fill"));
      d.arrow(h, box(x + 130, 400, "Rolle\nName", "fill"));
    });
  },
);

const wireframe = template(
  {
    slug: "wireframe-kit",
    name: "Wireframe-Kit",
    description: "Grobe Bildschirm-Entwürfe für Desktop und Mobil.",
    category: "ux",
  },
  (d) => {
    heading(d, "Wireframe-Kit", "Bausteine kopieren (Strg+C / Strg+V) und neu anordnen.");
    d.frame({ x: 0, y: 0, w: 1280, h: 800 }, "Desktop");
    d.box({ x: 0, y: 0, w: 1280, h: 64 }, "Logo        Navigation        Anmelden", { size: 16 });
    d.box({ x: 80, y: 120, w: 640, h: 300 }, "Hero-Bild");
    d.text(780, 140, "Überschrift", { size: 40, w: 420 });
    d.text(780, 210, "Kurzer Text, der den Nutzen erklärt.", { size: 18, w: 420 });
    d.box({ x: 780, y: 300, w: 200, h: 56 }, "Jetzt starten", { fill: "blue" });
    [0, 1, 2].forEach((i) => d.box({ x: 80 + i * 380, y: 480, w: 340, h: 240 }, `Karte ${i + 1}`));
    d.frame({ x: 1360, y: 0, w: 390, h: 800 }, "Mobil");
    d.box({ x: 1360, y: 0, w: 390, h: 56 }, "☰   Logo", { size: 16 });
    d.box({ x: 1384, y: 80, w: 342, h: 220 }, "Bild");
    d.text(1384, 320, "Überschrift", { size: 28, w: 342 });
    d.box({ x: 1384, y: 400, w: 342, h: 52 }, "Jetzt starten", { fill: "blue" });
    d.box({ x: 1384, y: 480, w: 342, h: 280 }, "Inhalt");
  },
);

const empathyMap = template(
  {
    slug: "empathy-map",
    name: "Empathy Map",
    description: "Was sagt, denkt, tut und fühlt die Zielperson?",
    category: "ux",
  },
  (d) => {
    heading(d, "Empathy Map", "Zuerst die Person beschreiben, dann die vier Felder füllen.");
    const cells = d.grid({ x: 0, y: 0 }, ["Sagt", "Denkt", "Tut", "Fühlt"], 2, 640, 480);
    const colors = ["yellow", "blue", "green", "pink"] as const;
    cells.forEach((c, i) => d.stickies(below(c, i < 2 ? 0 : 120), ["…"], colors[i]));
    d.box({ x: 560, y: 424, w: 248, h: 120 }, "Person\n(Name, Rolle)", {
      shape: "ellipse",
      fill: "violet",
    });
    const pains = d.columns({ x: 0, y: 1080 }, ["Frust (Pains)", "Wünsche (Gains)"], 640, 300);
    d.stickies(pains[0]!, ["…"], "orange");
    d.stickies(pains[1]!, ["…"], "green");
  },
);

const eisenhower = template(
  {
    slug: "eisenhower",
    name: "Eisenhower-Matrix",
    description: "Aufgaben nach Wichtigkeit und Dringlichkeit sortieren.",
    category: "planning",
  },
  (d) => {
    heading(
      d,
      "Eisenhower-Matrix",
      "Oben: wichtig. Links: dringend. Jede Aufgabe genau einmal einsortieren.",
    );
    const cells = d.grid(
      { x: 0, y: 0 },
      [
        "Wichtig & dringend: Sofort erledigen",
        "Wichtig, nicht dringend: Planen",
        "Dringend, nicht wichtig: Delegieren",
        "Weder noch: Weglassen",
      ],
      2,
      640,
      480,
    );
    const colors = ["pink", "green", "orange", "blue"] as const;
    cells.forEach((c, i) => d.stickies(c, ["Aufgabe"], colors[i]));
  },
);

const moodboard = template(
  {
    slug: "moodboard",
    name: "Moodboard",
    description: "Bilder, Farben und Schriften für einen Look sammeln.",
    category: "brainstorming",
  },
  (d) => {
    heading(d, "Moodboard", "Bilder per Drag & Drop hineinziehen und die Platzhalter ersetzen.");
    d.frame({ x: 0, y: 0, w: 1600, h: 1000 }, "Moodboard");
    const tiles: [number, number, number, number, string][] = [
      [40, 40, 600, 420, "Bild"],
      [680, 40, 400, 420, "Bild"],
      [1120, 40, 440, 200, "Bild"],
      [1120, 260, 440, 200, "Bild"],
      [40, 500, 400, 460, "Bild"],
    ];
    for (const [x, y, w, h, text] of tiles) d.box({ x, y, w, h }, text, { fill: "fill" });
    d.text(480, 500, "Farben", { size: 24, w: 300 });
    (["yellow", "orange", "pink", "violet", "blue", "green"] as const).forEach((c, i) =>
      d.box({ x: 480 + i * 110, y: 560, w: 90, h: 90 }, "", { fill: c }),
    );
    d.text(480, 700, "Schrift: Überschrift", { size: 36, w: 600 });
    d.text(480, 770, "Fließtext – ruhig, gut lesbar", { size: 18, w: 600 });
    d.stickies({ x: 1120, y: 480, w: 480, h: 480 }, ["Stimmung in drei Worten"], "yellow");
  },
);

const workshopAgenda = template(
  {
    slug: "workshop-agenda",
    name: "Workshop-Agenda",
    description: "Ablauf, Zeiten und Ziele eines Workshops.",
    category: "planning",
  },
  (d) => {
    heading(d, "Workshop-Agenda", "Zeiten anpassen; der Timer folgt in einer späteren Version.");
    d.frame({ x: 0, y: 0, w: 1000, h: 860 }, "Ablauf");
    const items = [
      ["09:00", "Ankommen & Check-in"],
      ["09:15", "Ziele und Regeln"],
      ["09:30", "Brainstorming"],
      ["10:15", "Pause"],
      ["10:30", "Ideen clustern & bewerten"],
      ["11:15", "Nächste Schritte"],
      ["11:45", "Check-out"],
    ] as const;
    items.forEach(([time, title], i) => {
      d.box({ x: 40, y: 40 + i * 110, w: 140, h: 80 }, time, { fill: "violet", size: 22 });
      d.box({ x: 200, y: 40 + i * 110, w: 760, h: 80 }, title, { size: 22 });
    });
    const side = d.columns({ x: 1060, y: 0 }, ["Ziele", "Parkplatz"], 440, 860);
    d.stickies(side[0]!, ["Ziel 1", "Ziel 2"], "green");
    d.stickies(side[1]!, ["Themen für später"], "orange");
  },
);

const okr = template(
  {
    slug: "okr",
    name: "OKR",
    description: "Ziele (Objectives) mit messbaren Schlüsselergebnissen.",
    category: "strategy",
  },
  (d) => {
    heading(d, "OKR", "2–3 Objectives, je 2–4 messbare Key Results mit Zielwert.");
    const cols = d.columns({ x: 0, y: 0 }, ["Objective 1", "Objective 2", "Objective 3"], 620, 820);
    cols.forEach((c) => {
      d.box({ x: c.x + INSET, y: c.y + INSET, w: c.w - INSET * 2, h: 100 }, "Ziel in einem Satz", {
        fill: "violet",
        size: 22,
      });
      d.stickies(below(c, 140), ["KR 1: von X auf Y", "KR 2: …", "KR 3: …"], "blue");
    });
  },
);

const persona = template(
  {
    slug: "persona",
    name: "Persona",
    description: "Steckbrief einer typischen Nutzerin oder eines typischen Nutzers.",
    category: "ux",
  },
  (d) => {
    heading(d, "Persona", "Auf echte Interviews stützen, nicht auf Annahmen.");
    d.frame({ x: 0, y: 0, w: 1400, h: 900 }, "Persona");
    d.box({ x: 40, y: 40, w: 300, h: 300 }, "Foto", { shape: "ellipse" });
    d.text(380, 60, "Name, Alter", { size: 40, w: 900 });
    d.text(380, 130, "Beruf · Wohnort · Lebenssituation", { size: 20, w: 900 });
    d.box({ x: 380, y: 200, w: 980, h: 140 }, "„Ein typisches Zitat der Persona.“", {
      fill: "yellow",
      size: 24,
    });
    const sections: [string, "green" | "pink" | "blue" | "violet"][] = [
      ["Ziele", "green"],
      ["Frustrationen", "pink"],
      ["Gewohnheiten", "blue"],
      ["Kanäle & Medien", "violet"],
    ];
    sections.forEach(([title, color], i) => {
      const x = 40 + i * 340;
      d.text(x, 380, title, { size: 22, w: 300 });
      d.sticky(x, 430, "…", color);
      d.sticky(x, 610, "…", color);
    });
  },
);

const campaign = template(
  {
    slug: "kampagnenplan",
    name: "Kampagnenplan",
    description: "Maßnahmen pro Woche und Kanal für eine Marketing-Kampagne.",
    category: "planning",
  },
  (d) => {
    heading(
      d,
      "Kampagnenplan",
      "Ziel und Botschaft oben festhalten, dann Maßnahmen pro Woche und Kanal.",
      1800,
    );
    d.box({ x: 0, y: 0, w: 900, h: 100 }, "Ziel: …", { fill: "green", size: 22 });
    d.box({ x: 940, y: 0, w: 900, h: 100 }, "Kernbotschaft: …", { fill: "yellow", size: 22 });
    const weeks = ["Woche 1", "Woche 2", "Woche 3", "Woche 4"];
    const channels = ["Social Media", "E-Mail", "Anzeigen", "Blog & SEO"];
    const colors = ["pink", "blue", "orange", "violet"] as const;
    const colW = STICKY + GAP * 2 + 60;
    const rowH = STICKY + GAP * 2;
    weeks.forEach((w, i) =>
      d.frame({ x: 220 + i * (colW + GAP), y: 160, w: colW, h: 60 + channels.length * rowH }, w),
    );
    channels.forEach((c, j) => {
      d.text(0, 220 + j * rowH + STICKY / 2 - 16, c, { size: 20, w: 200 });
      weeks.forEach((_, i) =>
        d.sticky(220 + i * (colW + GAP) + GAP + 30, 220 + j * rowH, "", colors[j]),
      );
    });
  },
);

/** Alle Startvorlagen in der Reihenfolge der Galerie. */
export const TEMPLATES: readonly Template[] = [
  brainstorming,
  retro,
  kanban,
  mindmap,
  flowchart,
  swot,
  userJourney,
  customerJourney,
  leanCanvas,
  businessModelCanvas,
  roadmap,
  orgChart,
  wireframe,
  empathyMap,
  eisenhower,
  moodboard,
  workshopAgenda,
  okr,
  persona,
  campaign,
];

export function findTemplate(slug: string): Template | undefined {
  return TEMPLATES.find((t) => t.slug === slug);
}

/** Nur die Beschreibung (ohne Formen) – z. B. für Server-Komponenten und Listen. */
export function templateMeta(t: Template): TemplateMeta {
  return { slug: t.slug, name: t.name, description: t.description, category: t.category };
}
