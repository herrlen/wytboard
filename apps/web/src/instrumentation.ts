/**
 * Läuft einmal beim Start des Next-Servers (Next `instrumentation`). Startet das regelmäßige
 * Leeren des Papierkorbs – Begründung für diesen Weg in `src/lib/trash-purge.ts`.
 */
export async function register() {
  // Nur im Node-Prozess: Datenbank und Dateisystem gibt es in der Edge-Laufzeit nicht.
  if (process.env.NEXT_RUNTIME !== "nodejs") return;
  const [{ purgeTrash }, { db }, { removeBoardAssets }, { scheduleTrashPurge }] = await Promise.all(
    [
      import("@wytboard/db"),
      import("./lib/db"),
      import("./lib/assets"),
      import("./lib/trash-purge"),
    ],
  );
  scheduleTrashPurge({
    purge: (olderThan) => purgeTrash(db, olderThan),
    removeAssets: removeBoardAssets,
  });
}
