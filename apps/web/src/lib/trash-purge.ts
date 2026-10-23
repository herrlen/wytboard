import type { PurgedBoard } from "@wytboard/db";
import { TECH_LIMITS } from "@wytboard/shared";

/**
 * Papierkorb nach Ablauf der Frist leeren (KONZEPT §7, AGB/AVV: 30 Tage).
 *
 * Warum ein Intervall im web-Prozess und kein Cronjob: Der Stack auf mittwald kennt keinen
 * Scheduler, und ein Cronjob bräuchte einen eigenen Container oder einen geschützten Endpunkt
 * samt neuem Secret (docs/DEPLOYMENT.md). web läuft ohnehin dauerhaft, wendet beim Start die
 * Migrationen an und ist der einzige Prozess, der die Dateien der Boards verwaltet
 * (`removeBoardAssets`, Volume `assets` mit Besitzer `node` aus dem web-Image) – sync hat dafür
 * weder ASSETS_DIR noch die Rechte. Gestartet wird in `src/instrumentation.ts`: einmal kurz nach
 * dem Start, danach alle sechs Stunden. Bei 30 Tagen Frist liegt ein Board so höchstens sechs
 * Stunden länger im Papierkorb.
 *
 * Mehrfaches Laufen (zwei web-Container beim Neuerstellen, ein Lauf überholt den nächsten) ist
 * harmlos: `purgeTrash` löscht unter einer Postgres-Advisory-Sperre, ein zweiter Lauf bekommt
 * eine leere Liste, und `removeBoardAssets` löscht mit `force` – fehlt das Verzeichnis, passiert
 * nichts.
 */

/** Abstand zwischen zwei Läufen */
export const TRASH_PURGE_INTERVAL_MS = 6 * 60 * 60 * 1000;
/** Erster Lauf kurz nach dem Start, damit er den Hochlauf (Migrationen, erste Anfragen) nicht stört */
export const TRASH_PURGE_START_DELAY_MS = 60 * 1000;

const DAY_MS = 24 * 60 * 60 * 1000;

export interface TrashPurgeDeps {
  purge: (olderThan: Date) => Promise<PurgedBoard[]>;
  removeAssets: (workspaceId: string, boardId: string) => Promise<void>;
  now?: () => Date;
  /** Protokoll ohne personenbezogene Daten (Regel 5) – nur Anzahlen */
  log?: (message: string) => void;
}

/** Stichtag: alles, was vor `retentionDays` Tagen in den Papierkorb kam, wird gelöscht. */
export function trashCutoff(now: Date, retentionDays = TECH_LIMITS.trashRetentionDays): Date {
  return new Date(now.getTime() - retentionDays * DAY_MS);
}

/** Ein Lauf. Liefert die Zahl der endgültig gelöschten Boards. */
export async function purgeExpiredTrash(deps: TrashPurgeDeps): Promise<number> {
  const log = deps.log ?? ((message: string) => console.log(message));
  const purged = await deps.purge(trashCutoff(deps.now?.() ?? new Date()));
  let failed = 0;
  // Zeilen sind schon weg; ein Fehler bei den Dateien eines Boards hält die übrigen nicht auf.
  for (const { workspaceId, boardId } of purged) {
    await deps.removeAssets(workspaceId, boardId).catch(() => {
      failed += 1;
    });
  }
  if (purged.length > 0) {
    log(`Papierkorb: ${purged.length} Boards endgültig gelöscht`);
  }
  if (failed > 0) {
    log(`Papierkorb: Dateien von ${failed} Boards konnten nicht entfernt werden`);
  }
  return purged.length;
}

/**
 * Plant die Läufe: einmal nach `startDelayMs`, dann alle `intervalMs`. Läufe überlappen im
 * selben Prozess nicht. Die Timer halten den Prozess nicht am Leben (`unref`). Liefert eine
 * Funktion zum Anhalten (Tests).
 */
export function scheduleTrashPurge(
  deps: TrashPurgeDeps,
  {
    startDelayMs = TRASH_PURGE_START_DELAY_MS,
    intervalMs = TRASH_PURGE_INTERVAL_MS,
  }: { startDelayMs?: number; intervalMs?: number } = {},
): () => void {
  let running = false;
  const run = async () => {
    if (running) return;
    running = true;
    try {
      await purgeExpiredTrash(deps);
    } catch {
      // Kein Fehlertext: er könnte Werte aus der Abfrage enthalten. Der nächste Lauf versucht es neu.
      console.error("Papierkorb: Aufräumen fehlgeschlagen");
    } finally {
      running = false;
    }
  };
  let interval: ReturnType<typeof setInterval> | undefined;
  const start = setTimeout(() => {
    void run();
    interval = setInterval(() => void run(), intervalMs);
    interval.unref?.();
  }, startDelayMs);
  start.unref?.();
  return () => {
    clearTimeout(start);
    if (interval) clearInterval(interval);
  };
}
