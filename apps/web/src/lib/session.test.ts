import { describe, expect, it, vi } from "vitest";

vi.mock("./auth", () => ({ auth: {} }));
const { safeNext } = await import("./session");

describe("safeNext", () => {
  it("erlaubt relative Pfade", () => {
    expect(safeNext("/w/team")).toBe("/w/team");
  });

  it("verwirft fremde und protokoll-relative Ziele", () => {
    expect(safeNext("https://evil.example")).toBe("/");
    expect(safeNext("//evil.example")).toBe("/");
    expect(safeNext("/\\evil.example")).toBe("/");
    expect(safeNext(null)).toBe("/");
  });
});
