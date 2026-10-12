import { TECH_LIMITS } from "@wytboard/shared";
import type {
  Direction,
  FlowEdge,
  FlowNode,
  Flowchart,
  NodeShape,
  ParseResult,
  Participant,
  Sequence,
  SequenceItem,
  Subgraph,
} from "./types.js";

class Fail extends Error {
  constructor(
    readonly code: "syntax" | "tooMany" | "unclosed",
    readonly line: number,
  ) {
    super(code);
  }
}

/** Mermaid-Text bereinigen: <br> → Zeilenumbruch, Anführungszeichen und Entities. */
export function cleanText(raw: string): string {
  let t = raw.trim();
  if (t.length >= 2 && t.startsWith('"') && t.endsWith('"')) t = t.slice(1, -1);
  return t
    .replace(/<br\s*\/?>/gi, "\n")
    .replace(/#quot;/g, '"')
    .replace(/#amp;/g, "&")
    .replace(/#lt;/g, "<")
    .replace(/#gt;/g, ">")
    .replace(/\*\*(.+?)\*\*/g, "$1")
    .trim();
}

interface Line {
  text: string;
  no: number;
}

/** Zeilen ohne Kommentare und Leerzeilen, mit Zeilennummer. */
function lines(src: string): Line[] {
  return src
    .split(/\r?\n/)
    .map((text, i) => ({ text: text.replace(/%%.*$/, "").trim(), no: i + 1 }))
    .filter((l) => l.text.length > 0);
}

/**
 * Liest Mermaid-Quelltext (Flowchart/Graph oder Sequenzdiagramm). Unterstützt wird eine
 * verbreitete Teilmenge; Styles, Klassen und Klicks werden übergangen und gezählt.
 */
export function parseMermaid(src: string): ParseResult {
  if (src.length > TECH_LIMITS.mermaidMaxChars) return { ok: false, error: { code: "tooLong" } };
  // Front-Matter (---\n…\n---) überspringen
  const body = src.replace(/^\s*---\n[\s\S]*?\n---\s*\n/, "");
  const all = lines(body);
  const first = all[0];
  if (!first) return { ok: false, error: { code: "empty" } };
  try {
    const header = first.text.split(/\s+/)[0]!.toLowerCase();
    if (header === "flowchart" || header === "graph") return parseFlowchart(first, all.slice(1));
    if (header === "sequencediagram") return parseSequence(all.slice(1));
    return { ok: false, error: { code: "unknownType", line: first.no } };
  } catch (e) {
    if (e instanceof Fail) return { ok: false, error: { code: e.code, line: e.line } };
    throw e;
  }
}

// ---- Flowchart ---------------------------------------------------------------

const DIRECTIONS: Record<string, Direction> = { TD: "TD", TB: "TD", BT: "BT", LR: "LR", RL: "RL" };
const IGNORED = /^(classDef|class|style|linkStyle|click|direction|accTitle|accDescr)\b/;

/** Öffnende → schließende Klammer und Form; längere Varianten zuerst. */
const BRACKETS: [open: string, close: string, shape: NodeShape][] = [
  ["(((", ")))", "ellipse"],
  ["((", "))", "ellipse"],
  ["([", "])", "ellipse"],
  ["[[", "]]", "rect"],
  ["[(", ")]", "rect"],
  ["[/", "/]", "rect"],
  ["[\\", "\\]", "rect"],
  ["[/", "\\]", "rect"],
  ["[\\", "/]", "rect"],
  ["{{", "}}", "diamond"],
  ["[", "]", "rect"],
  ["(", ")", "rect"],
  ["{", "}", "diamond"],
  [">", "]", "rect"],
];

const ID = /^[\p{L}\p{N}_]+/u;
const LINK = /^(<)?(-{2,}>|-{3,}|={2,}>|={3,}|-\.+->|-\.+-|-{2,}[ox]|={2,}[ox])(?:\s*\|([^|]*)\|)?/;
const LINK_LABELED =
  /^(<)?(--|==|-\.)\s*([^\s|>][^|]*?)\s*(-{2,}>|-{3,}|={2,}>|={3,}|\.-+>|\.-+|-{2,}[ox]|={2,}[ox])/;

/** Anweisungen einer Zeile, getrennt an „;“ außerhalb von Klammern und Anführungszeichen. */
function statements(text: string): string[] {
  const out: string[] = [];
  let depth = 0;
  let quoted = false;
  let cur = "";
  for (const ch of text) {
    if (ch === '"') quoted = !quoted;
    else if (!quoted && "[({".includes(ch)) depth++;
    else if (!quoted && "])}".includes(ch)) depth = Math.max(0, depth - 1);
    if (ch === ";" && !quoted && depth === 0) {
      out.push(cur);
      cur = "";
    } else cur += ch;
  }
  out.push(cur);
  return out.map((s) => s.trim()).filter(Boolean);
}

function parseFlowchart(header: Line, rest: Line[]): ParseResult {
  const dir = header.text.split(/\s+/)[1]?.toUpperCase();
  const direction = (dir && DIRECTIONS[dir]) || "TD";
  const nodes = new Map<string, FlowNode>();
  const edges: FlowEdge[] = [];
  const subgraphs: Subgraph[] = [];
  const open: Subgraph[] = [];
  let ignored = 0;
  let anon = 0;

  const touch = (id: string, label?: string, shape?: NodeShape, line = 0) => {
    let n = nodes.get(id);
    if (!n) {
      if (nodes.size >= TECH_LIMITS.mermaidMaxNodes) throw new Fail("tooMany", line);
      n = { id, label: id, shape: "rect" };
      nodes.set(id, n);
      for (const s of open) if (!s.nodes.includes(id)) s.nodes.push(id);
    }
    if (label !== undefined) n.label = label;
    if (shape) n.shape = shape;
    return n;
  };

  /** Liest einen Knotenverweis ab Position 0; gibt ID und Rest zurück. */
  const nodeRef = (s: string, line: number): { id: string; rest: string } => {
    const m = ID.exec(s);
    if (!m) throw new Fail("syntax", line);
    const id = m[0];
    let rest = s.slice(id.length);
    let matched = false;
    for (const [openB, closeB, shape] of BRACKETS) {
      if (!rest.startsWith(openB)) continue;
      const inner = rest.slice(openB.length);
      let from = 0;
      if (inner.trimStart().startsWith('"')) {
        const q = inner.indexOf('"');
        const q2 = inner.indexOf('"', q + 1);
        if (q2 < 0) throw new Fail("syntax", line);
        from = q2 + 1;
      }
      const end = inner.indexOf(closeB, from);
      if (end < 0) continue; // andere Klammerform mit gleichem Anfang versuchen
      touch(id, cleanText(inner.slice(0, end)), shape, line);
      rest = inner.slice(end + closeB.length);
      matched = true;
      break;
    }
    if (!matched && /^[[({]/.test(rest)) throw new Fail("syntax", line);
    if (!nodes.has(id)) touch(id, undefined, undefined, line);
    rest = rest.replace(/^:::[\w-]+/, "");
    return { id, rest: rest.trimStart() };
  };

  const group = (s: string, line: number): { ids: string[]; rest: string } => {
    const ids: string[] = [];
    let rest = s;
    for (;;) {
      const r = nodeRef(rest, line);
      ids.push(r.id);
      rest = r.rest;
      if (!rest.startsWith("&")) break;
      rest = rest.slice(1).trimStart();
    }
    return { ids, rest };
  };

  for (const l of rest) {
    for (const st of statements(l.text)) {
      if (IGNORED.test(st)) {
        ignored++;
        continue;
      }
      const sub = /^subgraph\s+(.+)$/.exec(st);
      if (sub) {
        const m = /^([\p{L}\p{N}_-]+)\s*\[(.+)\]$/u.exec(sub[1]!.trim());
        const title = cleanText(m ? m[2]! : sub[1]!);
        const s: Subgraph = { id: m ? m[1]! : `sg${++anon}`, title, nodes: [] };
        subgraphs.push(s);
        open.push(s);
        continue;
      }
      if (st === "end") {
        if (!open.pop()) throw new Fail("syntax", l.no);
        continue;
      }
      let { ids: left, rest: tail } = group(st, l.no);
      while (tail.length > 0) {
        const m = LINK.exec(tail) ?? LINK_LABELED.exec(tail);
        if (!m) throw new Fail("syntax", l.no);
        const labeled = m.length === 5;
        const back = m[1] === "<";
        const token = labeled ? `${m[2]}${m[4]}` : m[2]!;
        const label = labeled ? cleanText(m[3] ?? "") : m[3] !== undefined ? cleanText(m[3]) : "";
        tail = tail.slice(m[0].length).trimStart();
        const right = group(tail, l.no);
        tail = right.rest;
        const end = token.at(-1);
        for (const from of left)
          for (const to of right.ids) {
            if (edges.length >= TECH_LIMITS.mermaidMaxNodes * 2) throw new Fail("tooMany", l.no);
            edges.push({
              from,
              to,
              ...(label ? { label } : {}),
              dash: token.includes("."),
              thick: token.includes("="),
              startHead: back,
              endHead: end === ">" || end === "x" || end === "o",
            });
          }
        left = right.ids;
      }
    }
  }
  if (open.length > 0) throw new Fail("unclosed", rest.at(-1)?.no ?? header.no);
  const diagram: Flowchart = {
    type: "flowchart",
    direction,
    nodes: [...nodes.values()],
    edges,
    subgraphs: subgraphs.filter((s) => s.nodes.length > 0),
  };
  return { ok: true, diagram, ignored };
}

// ---- Sequenzdiagramm -----------------------------------------------------------

const ARROWS: [token: string, dash: boolean, head: "arrow" | "none" | "cross"][] = [
  ["-->>", true, "arrow"],
  ["->>", false, "arrow"],
  ["--x", true, "cross"],
  ["-x", false, "cross"],
  ["--)", true, "arrow"],
  ["-)", false, "arrow"],
  ["-->", true, "none"],
  ["->", false, "none"],
];
const BLOCKS = /^(loop|alt|opt|par|critical|break|rect)\b\s*(.*)$/i;
const ELSE = /^(else|and|option)\b\s*(.*)$/i;
const SEQ_IGNORED =
  /^(autonumber|activate|deactivate|title|accTitle|accDescr|create|destroy|box|link|links|properties|details)\b/i;

function parseSequence(rest: Line[]): ParseResult {
  const participants = new Map<string, Participant>();
  const items: SequenceItem[] = [];
  let ignored = 0;
  let depth = 0;

  const touch = (raw: string, line: number, label?: string, actor = false): string => {
    const id = raw.trim();
    if (!id) throw new Fail("syntax", line);
    let p = participants.get(id);
    if (!p) {
      if (participants.size + items.length >= TECH_LIMITS.mermaidMaxNodes)
        throw new Fail("tooMany", line);
      p = { id, label: label ?? id, actor };
      participants.set(id, p);
    } else if (label !== undefined) p.label = label;
    return id;
  };

  for (const l of rest) {
    const t = l.text;
    const decl = /^(participant|actor)\s+(.+?)(?:\s+as\s+(.+))?$/i.exec(t);
    if (decl) {
      const label = decl[3] !== undefined ? cleanText(decl[3]) : undefined;
      touch(decl[2]!, l.no, label, decl[1]!.toLowerCase() === "actor");
      continue;
    }
    if (SEQ_IGNORED.test(t)) {
      ignored++;
      continue;
    }
    const note = /^note\s+(left of|right of|over)\s+([^:]+):\s*(.*)$/i.exec(t);
    if (note) {
      const side = note[1]!.toLowerCase().startsWith("left")
        ? "left"
        : note[1]!.toLowerCase().startsWith("right")
          ? "right"
          : "over";
      const over = note[2]!.split(",").map((p) => touch(p, l.no));
      items.push({ kind: "note", over, side, text: cleanText(note[3]!) });
      continue;
    }
    const block = BLOCKS.exec(t);
    if (block) {
      depth++;
      items.push({
        kind: "blockStart",
        block: block[1]!.toLowerCase(),
        label: cleanText(block[2]!),
      });
      continue;
    }
    const other = ELSE.exec(t);
    if (other && depth > 0) {
      items.push({ kind: "blockElse", label: cleanText(`${other[1]} ${other[2]}`) });
      continue;
    }
    if (/^end$/i.test(t)) {
      if (depth === 0) throw new Fail("syntax", l.no);
      depth--;
      items.push({ kind: "blockEnd" });
      continue;
    }
    const msg = parseMessage(t);
    if (msg) {
      if (participants.size + items.length >= TECH_LIMITS.mermaidMaxNodes)
        throw new Fail("tooMany", l.no);
      items.push({
        kind: "message",
        from: touch(msg.from, l.no),
        to: touch(msg.to, l.no),
        text: cleanText(msg.text),
        dash: msg.dash,
        head: msg.head,
      });
      continue;
    }
    throw new Fail("syntax", l.no);
  }
  if (depth > 0) throw new Fail("unclosed", rest.at(-1)?.no ?? 1);
  const diagram: Sequence = { type: "sequence", participants: [...participants.values()], items };
  return { ok: true, diagram, ignored };
}

function parseMessage(t: string): {
  from: string;
  to: string;
  text: string;
  dash: boolean;
  head: "arrow" | "none" | "cross";
} | null {
  const colon = t.indexOf(":");
  const head = colon >= 0 ? t.slice(0, colon) : t;
  const text = colon >= 0 ? t.slice(colon + 1) : "";
  for (const [token, dash, kind] of ARROWS) {
    // „<<->>“ (beidseitig) wie „->>“ behandeln
    const i = head.indexOf(token);
    if (i <= 0) continue;
    const from = head.slice(0, i).replace(/<<$/, "").trim();
    const to = head
      .slice(i + token.length)
      .replace(/^[+-]/, "")
      .trim();
    if (!from || !to) continue;
    return { from, to, text, dash, head: kind };
  }
  return null;
}
