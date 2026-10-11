import { describe, expect, it } from "vitest";
import { hashToken, newToken } from "./tokens";

describe("tokens", () => {
  it("erzeugt verschiedene Tokens mit ausreichend Länge", () => {
    const a = newToken();
    expect(a).not.toBe(newToken());
    expect(a.length).toBeGreaterThanOrEqual(43);
  });

  it("hasht deterministisch als sha256-hex", () => {
    expect(hashToken("abc")).toBe(hashToken("abc"));
    expect(hashToken("abc")).toMatch(/^[0-9a-f]{64}$/);
  });
});
