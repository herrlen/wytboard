import type { Direction } from "./types.js";

export interface LayoutNode {
  id: string;
  w: number;
  h: number;
}

export interface LayoutEdge {
  from: string;
  to: string;
}

/** Abstand zwischen Ebenen und zwischen Knoten einer Ebene (Welteinheiten). */
export const RANK_GAP = 64;
export const NODE_GAP = 40;
/** Breite eines Platzhalters für Kanten über mehrere Ebenen */
const DUMMY = 16;
const SWEEPS = 4;

interface Item {
  id: string;
  /** Ausdehnung quer zur Flussrichtung bzw. entlang */
  cross: number;
  main: number;
  dummy: boolean;
}

/**
 * Ebenen-Layout (vereinfachtes Sugiyama): Zyklen per Tiefensuche brechen, Ebenen nach längstem
 * Pfad, Reihenfolge per Baryzentrum, Lage quer zur Flussrichtung zum Mittel der Nachbarn hin.
 * Gibt die linke obere Ecke je Knoten zurück, das Ganze beginnt bei (0, 0).
 */
export function layered(
  nodes: readonly LayoutNode[],
  edges: readonly LayoutEdge[],
  direction: Direction,
): Map<string, { x: number; y: number }> {
  const vertical = direction === "TD" || direction === "BT";
  const ids = nodes.map((n) => n.id);
  const known = new Set(ids);
  const dag = acyclic(
    ids,
    edges.filter((e) => known.has(e.from) && known.has(e.to) && e.from !== e.to),
  );

  // Ebenen: längster Pfad von den Quellen
  const rank = new Map(ids.map((id) => [id, 0]));
  const incoming = new Map(ids.map((id) => [id, 0]));
  const out = new Map<string, string[]>(ids.map((id) => [id, []]));
  for (const e of dag) {
    out.get(e.from)!.push(e.to);
    incoming.set(e.to, incoming.get(e.to)! + 1);
  }
  const queue = ids.filter((id) => incoming.get(id) === 0);
  while (queue.length) {
    const id = queue.shift()!;
    for (const to of out.get(id)!) {
      rank.set(to, Math.max(rank.get(to)!, rank.get(id)! + 1));
      incoming.set(to, incoming.get(to)! - 1);
      if (incoming.get(to) === 0) queue.push(to);
    }
  }

  // Ebenen mit Platzhaltern für lange Kanten
  const items = new Map<string, Item>();
  for (const n of nodes)
    items.set(n.id, {
      id: n.id,
      cross: vertical ? n.w : n.h,
      main: vertical ? n.h : n.w,
      dummy: false,
    });
  const links: [string, string][] = [];
  let dummies = 0;
  for (const e of dag) {
    let prev = e.from;
    for (let r = rank.get(e.from)! + 1; r < rank.get(e.to)!; r++) {
      const id = `\u0000${dummies++}`;
      items.set(id, { id, cross: DUMMY, main: 0, dummy: true });
      rank.set(id, r);
      links.push([prev, id]);
      prev = id;
    }
    links.push([prev, e.to]);
  }
  const maxRank = Math.max(0, ...rank.values());
  const layers: string[][] = Array.from({ length: maxRank + 1 }, () => []);
  // Startreihenfolge: Reihenfolge im Quelltext
  for (const id of [...items.keys()]) layers[rank.get(id)!]!.push(id);

  const up = new Map<string, string[]>();
  const down = new Map<string, string[]>();
  for (const [a, b] of links) {
    (down.get(a) ?? down.set(a, []).get(a)!).push(b);
    (up.get(b) ?? up.set(b, []).get(b)!).push(a);
  }

  // Reihenfolge: Baryzentrum der Nachbarn in der vorigen bzw. nächsten Ebene
  const order = () => {
    const pos = new Map<string, number>();
    for (const layer of layers) layer.forEach((id, i) => pos.set(id, i));
    return pos;
  };
  for (let sweep = 0; sweep < SWEEPS; sweep++) {
    const downward = sweep % 2 === 0;
    const range = downward
      ? layers.map((_, i) => i).slice(1)
      : layers
          .map((_, i) => i)
          .slice(0, -1)
          .reverse();
    for (const r of range) {
      const pos = order();
      const neighbors = downward ? up : down;
      const layer = layers[r]!;
      const bary = new Map(
        layer.map((id, i) => {
          const ns = neighbors.get(id) ?? [];
          return [id, ns.length ? ns.reduce((a, n) => a + pos.get(n)!, 0) / ns.length : i];
        }),
      );
      layer.sort((a, b) => bary.get(a)! - bary.get(b)!);
    }
  }

  // Lage quer zur Flussrichtung: zuerst dicht gepackt, dann zu den Nachbarn hin ausgerichtet
  const center = new Map<string, number>();
  const pack = (layer: string[]) => {
    let at = 0;
    for (const id of layer) {
      const it = items.get(id)!;
      center.set(id, at + it.cross / 2);
      at += it.cross + NODE_GAP;
    }
  };
  for (const layer of layers) pack(layer);
  const align = (layer: string[], neighbors: Map<string, string[]>) => {
    const want = layer.map((id) => {
      const ns = neighbors.get(id) ?? [];
      return ns.length ? ns.reduce((a, n) => a + center.get(n)!, 0) / ns.length : center.get(id)!;
    });
    // Überlappungen auflösen, Reihenfolge beibehalten: erst von links, dann von rechts schieben
    const c = [...want];
    for (let i = 1; i < layer.length; i++) {
      const min =
        c[i - 1]! + (items.get(layer[i - 1]!)!.cross + items.get(layer[i]!)!.cross) / 2 + NODE_GAP;
      c[i] = Math.max(c[i]!, min);
    }
    // Mittelwert der Verschiebung zurücknehmen, damit die Ebene nicht nach rechts wandert
    const shift = c.reduce((a, v, i) => a + v - want[i]!, 0) / Math.max(1, c.length);
    // Gleichmäßiges Verschieben erhält die Abstände
    for (let i = 0; i < layer.length; i++) center.set(layer[i]!, c[i]! - shift);
  };
  for (let pass = 0; pass < 3; pass++) {
    for (let r = 1; r < layers.length; r++) align(layers[r]!, up);
    for (let r = layers.length - 2; r >= 0; r--) align(layers[r]!, down);
  }

  // Entlang der Flussrichtung: Ebenen nach der höchsten Ausdehnung
  const mainSize = layers.map((layer) => Math.max(0, ...layer.map((id) => items.get(id)!.main)));
  const mainStart: number[] = [];
  let at = 0;
  for (const size of mainSize) {
    mainStart.push(at);
    at += size + RANK_GAP;
  }
  const total = at - RANK_GAP;

  const minCross = Math.min(
    ...[...items.values()].filter((i) => !i.dummy).map((i) => center.get(i.id)! - i.cross / 2),
  );
  const result = new Map<string, { x: number; y: number }>();
  for (const n of nodes) {
    const it = items.get(n.id)!;
    const r = rank.get(n.id)!;
    const crossPos = center.get(n.id)! - it.cross / 2 - minCross;
    // In der Ebene mittig entlang der Flussrichtung
    let mainPos = mainStart[r]! + (mainSize[r]! - it.main) / 2;
    if (direction === "BT" || direction === "RL") mainPos = total - mainPos - it.main;
    result.set(n.id, vertical ? { x: crossPos, y: mainPos } : { x: mainPos, y: crossPos });
  }
  return result;
}

/** Kanten ohne Zyklen: Rückwärtskanten einer Tiefensuche werden umgedreht. */
function acyclic(ids: readonly string[], edges: readonly LayoutEdge[]): LayoutEdge[] {
  const out = new Map<string, LayoutEdge[]>(ids.map((id) => [id, []]));
  for (const e of edges) out.get(e.from)!.push(e);
  const state = new Map<string, 1 | 2>();
  const result: LayoutEdge[] = [];
  const visit = (start: string) => {
    // Iterativ, damit lange Ketten den Stack nicht sprengen
    const stack: { id: string; i: number }[] = [{ id: start, i: 0 }];
    state.set(start, 1);
    while (stack.length) {
      const top = stack[stack.length - 1]!;
      const list = out.get(top.id)!;
      if (top.i >= list.length) {
        state.set(top.id, 2);
        stack.pop();
        continue;
      }
      const e = list[top.i++]!;
      const s = state.get(e.to);
      if (s === 1) result.push({ from: e.to, to: e.from });
      else {
        result.push(e);
        if (s === undefined) {
          state.set(e.to, 1);
          stack.push({ id: e.to, i: 0 });
        }
      }
    }
  };
  for (const id of ids) if (!state.has(id)) visit(id);
  return result;
}
