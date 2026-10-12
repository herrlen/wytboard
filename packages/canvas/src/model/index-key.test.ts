import { describe, expect, it } from "vitest";
import { compareIndex, isValidIndexKey, keyBetween, keysBetween } from "./index-key.js";

describe("Fractional Index", () => {
  it("erzeugt Schlüssel strikt zwischen zwei Schlüsseln", () => {
    const a = keyBetween(null, null);
    const b = keyBetween(a, null);
    const mid = keyBetween(a, b);
    expect(a < mid && mid < b).toBe(true);
    const before = keyBetween(null, a);
    expect(before < a).toBe(true);
  });

  it("bleibt beim fortlaufenden Anhängen kurz", () => {
    let key: string | null = null;
    for (let i = 0; i < 5000; i++) key = keyBetween(key, null);
    expect(key!.length).toBeLessThanOrEqual(4);
  });

  it("keysBetween liefert n aufsteigende, gültige Schlüssel", () => {
    const a = keyBetween(null, null);
    const b = keyBetween(a, null);
    const keys = keysBetween(a, b, 100);
    expect(keys).toHaveLength(100);
    expect([...keys].sort()).toEqual(keys);
    expect(new Set(keys).size).toBe(100);
    expect(keys.every(isValidIndexKey)).toBe(true);
    expect(keys[0]! > a && keys[99]! < b).toBe(true);
  });

  it("weist ungültige Schlüssel ab", () => {
    expect(isValidIndexKey("a0")).toBe(true);
    expect(isValidIndexKey("a10")).toBe(false); // endet auf 0
    expect(isValidIndexKey("!")).toBe(false);
    expect(isValidIndexKey("")).toBe(false);
    expect(() => keyBetween("a1", "a0")).toThrow();
  });

  it("löst gleiche Schlüssel über die ID auf", () => {
    expect(compareIndex({ index: "a0", id: "b" }, { index: "a0", id: "a" })).toBe(1);
    expect(compareIndex({ index: "a0", id: "z" }, { index: "a1", id: "a" })).toBe(-1);
  });
});
