import { after } from "next/server";

/**
 * Arbeit nach der Antwort (Next `after`): Der Browser bekommt seine Antwort immer gleich schnell,
 * egal ob es eine Adresse gibt. Außerhalb einer Next-Anfrage (Skripte, Tests) im Hintergrund.
 * `failure` landet im Log, wenn die Arbeit scheitert – ohne Adresse (CLAUDE.md, Regel 5).
 */
export function runAfterResponse(task: () => Promise<void>, failure: string): void {
  const safe = () =>
    task().catch(() => {
      console.error(failure);
    });
  try {
    after(safe);
  } catch {
    void safe();
  }
}
