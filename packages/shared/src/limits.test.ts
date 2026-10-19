import { describe, expect, it } from "vitest";
import { PLAN_LIMITS, PLANS, isWithinLimit, limitsFor } from "./limits.js";

describe("limits", () => {
  it("definiert Limits für jeden Plan", () => {
    for (const plan of PLANS) expect(PLAN_LIMITS[plan]).toBeDefined();
  });

  it("Free hat 3 Boards und 10 KI-Credits (KONZEPT §3)", () => {
    expect(limitsFor("free").editableBoards).toBe(3);
    expect(limitsFor("free").aiCreditsPerMonth).toBe(10);
  });

  it("isWithinLimit behandelt null als unbegrenzt", () => {
    expect(isWithinLimit(null, 10_000)).toBe(true);
    expect(isWithinLimit(3, 2)).toBe(true);
    expect(isWithinLimit(3, 3)).toBe(false);
  });

  it("gibt PDF und Versionen bis zum Billing allen Plänen frei", () => {
    expect(limitsFor("free").pdfExport).toBe(true);
    expect(limitsFor("free").versionRetentionDays).toBe(365);
    expect(limitsFor("free").editableBoards).toBe(3);
    expect(limitsFor("free", true).pdfExport).toBe(false);
    expect(limitsFor("free", true).versionRetentionDays).toBe(0);
    // MCP für alle bis zum Billing (ADR-008)
    expect(limitsFor("free").mcp).toBe(true);
    expect(limitsFor("free", true).mcp).toBe(false);
  });
});
