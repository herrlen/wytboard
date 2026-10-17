import { describe, expect, it } from "vitest";
import { addressKey, allow } from "./rate-limit";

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

describe("addressKey", () => {
  it("zählt je Adresse unter einem Hash, nie unter der Adresse selbst", () => {
    const key = addressKey("pw-login", "Len@Example.com");
    expect(key).toMatch(/^pw-login:[A-Za-z0-9_-]{43}$/);
    expect(key.toLowerCase()).not.toContain("len");
    expect(key.toLowerCase()).not.toContain("example");
  });

  it("normalisiert wie zuvor: Groß-/Kleinschreibung und Leerzeichen zählen nicht", () => {
    expect(addressKey("pw-login", "  len@example.COM ")).toBe(
      addressKey("pw-login", "len@example.com"),
    );
  });

  it("andere Adresse oder anderer Zähler → anderer Schlüssel", () => {
    const key = addressKey("pw-login", "len@example.com");
    expect(addressKey("pw-login", "nora@example.com")).not.toBe(key);
    expect(addressKey("pw-reset", "len@example.com")).not.toBe(key);
  });

  it("Limit greift über den Hash wie über die Adresse", () => {
    const mail = `limit-${Math.random()}@example.com`;
    expect(allow(addressKey("t", mail), 1, 1000, 0)).toBe(true);
    expect(allow(addressKey("t", mail.toUpperCase()), 1, 1000, 10)).toBe(false);
    expect(allow(addressKey("t", `x${mail}`), 1, 1000, 10)).toBe(true);
  });
});
