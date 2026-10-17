import { describe, expect, it } from "vitest";
import {
  canEditWhileLocked,
  canManageBoard,
  canSendSessionCommand,
  sessionCommandSchema,
  timerRemaining,
} from "./session.js";

describe("Sitzungskanal", () => {
  it("prüft Befehle", () => {
    expect(sessionCommandSchema.safeParse({ t: "timer.start", durationMs: 300_000 }).success).toBe(
      true,
    );
    expect(sessionCommandSchema.safeParse({ t: "timer.start", durationMs: 1e9 }).success).toBe(
      false,
    );
    expect(
      sessionCommandSchema.safeParse({ t: "reaction", emoji: "<script>", at: { x: 0, y: 0 } })
        .success,
    ).toBe(false);
    expect(sessionCommandSchema.safeParse({ t: "vote.start", votesPerPerson: 21 }).success).toBe(
      false,
    );
    expect(sessionCommandSchema.safeParse({ t: "vote.cast", shapeId: "a", delta: 2 }).success).toBe(
      false,
    );
  });

  it("vergibt Rechte je Rolle", () => {
    expect(canSendSessionCommand("viewer", "vote.cast")).toBe(true);
    expect(canSendSessionCommand("viewer", "reaction")).toBe(true);
    expect(canSendSessionCommand("viewer", "timer.start")).toBe(false);
    expect(canSendSessionCommand("commenter", "summon")).toBe(false);
    expect(canSendSessionCommand("editor", "summon")).toBe(true);
    expect(canSendSessionCommand("editor", "lock")).toBe(false);
    expect(canSendSessionCommand("owner", "lock")).toBe(true);
    expect(canSendSessionCommand("commenter", "comments.changed")).toBe(true);
    expect(canSendSessionCommand("viewer", "comments.changed")).toBe(false);
    expect(canSendSessionCommand("commenter", "restored")).toBe(false);
  });

  it("sperrt Editoren, aber nicht den Owner", () => {
    expect(canEditWhileLocked("editor", false)).toBe(true);
    expect(canEditWhileLocked("editor", true)).toBe(false);
    expect(canEditWhileLocked("owner", true)).toBe(true);
    expect(canEditWhileLocked("viewer", false)).toBe(false);
  });

  it("Dashboard: Bearbeiten ab Editor, Löschen nur Owner oder Ersteller", () => {
    expect(canManageBoard("editor", false, false, "edit")).toBe(true);
    expect(canManageBoard("viewer", false, true, "edit")).toBe(false);
    expect(canManageBoard("commenter", false, false, "edit")).toBe(false);
    // Gesperrtes Board: nur der Owner
    expect(canManageBoard("editor", true, true, "edit")).toBe(false);
    expect(canManageBoard("owner", true, false, "edit")).toBe(true);
    // Löschen: fremdes Board eines Editors nein, eigenes ja, Owner immer
    expect(canManageBoard("editor", false, false, "delete")).toBe(false);
    expect(canManageBoard("editor", false, true, "delete")).toBe(true);
    expect(canManageBoard("owner", false, false, "delete")).toBe(true);
    // Ersteller, dem das Board auf „Ansehen“ gestellt wurde, löscht nicht
    expect(canManageBoard("viewer", false, true, "delete")).toBe(false);
    expect(canManageBoard("editor", true, true, "delete")).toBe(false);
  });

  it("rechnet die Restzeit mit Uhrabweichung", () => {
    const timer = { durationMs: 60_000, endsAt: 100_000, pausedRemainingMs: null, by: "A" };
    // Client-Uhr geht 5 s nach: Serverzeit = Client + 5000
    expect(timerRemaining(timer, 45_000, 5_000)).toBe(50_000);
    expect(timerRemaining(timer, 200_000, 0)).toBe(0);
    expect(timerRemaining({ ...timer, endsAt: null, pausedRemainingMs: 12_000 }, 999_999, 0)).toBe(
      12_000,
    );
  });
});
