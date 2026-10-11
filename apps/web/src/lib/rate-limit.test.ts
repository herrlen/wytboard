import { describe, expect, it } from "vitest";
import { allow } from "./rate-limit";

describe("allow", () => {
  it("lässt max Anfragen im Fenster zu und sperrt danach", () => {
    const key = `test-${Math.random()}`;
    expect(allow(key, 2, 1000, 0)).toBe(true);
    expect(allow(key, 2, 1000, 10)).toBe(true);
    expect(allow(key, 2, 1000, 20)).toBe(false);
  });

  it("gibt nach Ablauf des Fensters wieder frei", () => {
    const key = `test-${Math.random()}`;
    allow(key, 1, 1000, 0);
    expect(allow(key, 1, 1000, 1500)).toBe(true);
  });
});
