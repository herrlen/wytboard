import { afterEach, describe, expect, it, vi } from "vitest";
import {
  purgeExpiredTrash,
  scheduleTrashPurge,
  TRASH_PURGE_INTERVAL_MS,
  trashCutoff,
} from "./trash-purge";

const ws = "6f1c7d4e-3b9a-4f5e-8c1d-2a3b4c5d6e7f";
const b1 = "0b6a5b4c-1d2e-4f3a-9b8c-7d6e5f4a3b2c";
const b2 = "1c7b6c5d-2e3f-4a4b-8c9d-8e7f6a5b4c3d";

afterEach(() => {
  vi.useRealTimers();
});

describe("trashCutoff", () => {
  it("liegt genau 30 Tage vor jetzt", () => {
    const now = new Date("2026-10-31T12:00:00Z");
    expect(trashCutoff(now).toISOString()).toBe("2026-10-01T12:00:00.000Z");
  });
});

describe("purgeExpiredTrash", () => {
  it("löscht mit dem 30-Tage-Stichtag und entfernt danach die Dateien jedes Boards", async () => {
    const calls: string[] = [];
    const purge = vi.fn(async (olderThan: Date) => {
      calls.push(`purge ${olderThan.toISOString()}`);
      return [
        { workspaceId: ws, boardId: b1 },
        { workspaceId: ws, boardId: b2 },
      ];
    });
    const removeAssets = vi.fn(async (w: string, b: string) => {
      calls.push(`rm ${w}/${b}`);
    });
    const log = vi.fn();
    const n = await purgeExpiredTrash({
      purge,
      removeAssets,
      now: () => new Date("2026-10-31T00:00:00Z"),
      log,
    });
    expect(n).toBe(2);
    expect(calls).toEqual(["purge 2026-10-01T00:00:00.000Z", `rm ${ws}/${b1}`, `rm ${ws}/${b2}`]);
    expect(log).toHaveBeenCalledWith("Papierkorb: 2 Boards endgültig gelöscht");
  });

  it("macht ohne abgelaufene Boards nichts und schreibt nichts ins Protokoll", async () => {
    const removeAssets = vi.fn();
    const log = vi.fn();
    expect(await purgeExpiredTrash({ purge: async () => [], removeAssets, log })).toBe(0);
    expect(removeAssets).not.toHaveBeenCalled();
    expect(log).not.toHaveBeenCalled();
  });

  it("ein Fehler bei den Dateien eines Boards hält die übrigen nicht auf", async () => {
    const removeAssets = vi
      .fn<(w: string, b: string) => Promise<void>>()
      .mockRejectedValueOnce(new Error("EACCES"))
      .mockResolvedValueOnce();
    const log = vi.fn();
    await purgeExpiredTrash({
      purge: async () => [
        { workspaceId: ws, boardId: b1 },
        { workspaceId: ws, boardId: b2 },
      ],
      removeAssets,
      log,
    });
    expect(removeAssets).toHaveBeenCalledTimes(2);
    expect(log).toHaveBeenCalledWith(
      "Papierkorb: Dateien von 1 Boards konnten nicht entfernt werden",
    );
  });
});

describe("scheduleTrashPurge", () => {
  it("läuft einmal nach dem Start und dann im Intervall", async () => {
    vi.useFakeTimers();
    const purge = vi.fn(async () => []);
    const stop = scheduleTrashPurge(
      { purge, removeAssets: async () => {} },
      { startDelayMs: 1000, intervalMs: TRASH_PURGE_INTERVAL_MS },
    );
    expect(purge).not.toHaveBeenCalled();
    await vi.advanceTimersByTimeAsync(1000);
    expect(purge).toHaveBeenCalledTimes(1);
    await vi.advanceTimersByTimeAsync(TRASH_PURGE_INTERVAL_MS);
    expect(purge).toHaveBeenCalledTimes(2);
    stop();
    await vi.advanceTimersByTimeAsync(TRASH_PURGE_INTERVAL_MS * 2);
    expect(purge).toHaveBeenCalledTimes(2);
  });

  it("überlappt nicht und übersteht einen fehlgeschlagenen Lauf", async () => {
    vi.useFakeTimers();
    const error = vi.spyOn(console, "error").mockImplementation(() => {});
    let release: () => void = () => {};
    const purge = vi
      .fn<(olderThan: Date) => Promise<[]>>()
      .mockImplementationOnce(
        () =>
          new Promise((resolve) => {
            release = () => resolve([]);
          }),
      )
      .mockRejectedValueOnce(new Error("DB weg"))
      .mockResolvedValue([]);
    const stop = scheduleTrashPurge(
      { purge, removeAssets: async () => {} },
      { startDelayMs: 0, intervalMs: 100 },
    );
    await vi.advanceTimersByTimeAsync(0);
    expect(purge).toHaveBeenCalledTimes(1);
    // Erster Lauf hängt noch: Intervall-Ticks starten keinen zweiten
    await vi.advanceTimersByTimeAsync(300);
    expect(purge).toHaveBeenCalledTimes(1);
    release();
    await vi.advanceTimersByTimeAsync(100);
    expect(purge).toHaveBeenCalledTimes(2);
    expect(error).toHaveBeenCalledWith("Papierkorb: Aufräumen fehlgeschlagen");
    await vi.advanceTimersByTimeAsync(100);
    expect(purge).toHaveBeenCalledTimes(3);
    stop();
    error.mockRestore();
  });
});
