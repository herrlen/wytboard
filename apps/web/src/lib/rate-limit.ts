/**
 * Einfacher Zähler im Speicher (eine Web-Instanz). Reicht gegen Mail-Bombing einzelner Adressen;
 * ab mehreren Instanzen nach Redis verschieben.
 */
const hits = new Map<string, number[]>();

export function allow(key: string, max: number, windowMs: number, now = Date.now()): boolean {
  const recent = (hits.get(key) ?? []).filter((t) => now - t < windowMs);
  if (recent.length >= max) {
    hits.set(key, recent);
    return false;
  }
  recent.push(now);
  hits.set(key, recent);
  return true;
}
