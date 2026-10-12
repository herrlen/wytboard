import type { FrameShape, Shape } from "./model/shape.js";

/** Eintrag der Frame-Liste: Frame plus Anzahl direkt enthaltener Formen. */
export interface FrameEntry {
  id: string;
  name: string;
  count: number;
}

/**
 * Frames in Lesereihenfolge: zeilenweise von oben nach unten, in der Zeile von links nach rechts.
 * Frames gehören zur selben Zeile, wenn ihr oberer Rand höchstens eine halbe Höhe unter dem
 * oberen Rand des ersten Frames der Zeile liegt.
 */
export function framesInReadingOrder(frames: readonly FrameShape[]): FrameShape[] {
  const byTop = [...frames].sort((a, b) => a.y - b.y || a.x - b.x || (a.id < b.id ? -1 : 1));
  const rows: FrameShape[][] = [];
  for (const f of byTop) {
    const row = rows[rows.length - 1];
    const first = row?.[0];
    if (row && first && f.y < first.y + first.h / 2) row.push(f);
    else rows.push([f]);
  }
  return rows.flatMap((row) => row.sort((a, b) => a.x - b.x || a.y - b.y));
}

/** Frame-Liste für die Seitenleiste. */
export function frameEntries(shapes: readonly Shape[]): FrameEntry[] {
  const counts = new Map<string, number>();
  const frames: FrameShape[] = [];
  for (const s of shapes) {
    if (s.type === "frame") frames.push(s);
    else if (s.parentId) counts.set(s.parentId, (counts.get(s.parentId) ?? 0) + 1);
  }
  return framesInReadingOrder(frames).map((f) => ({
    id: f.id,
    name: f.name,
    count: counts.get(f.id) ?? 0,
  }));
}
