import { describe, expect, it } from "vitest";
import { slugify, withSuffix } from "./slug.js";

const SLUG = /^[a-z0-9](?:[a-z0-9-]{1,46}[a-z0-9])$/;

describe("slugify", () => {
  it("schreibt Umlaute aus und ersetzt Sonderzeichen", () => {
    expect(slugify("Müller & Söhne GmbH")).toBe("mueller-soehne-gmbh");
  });

  it("erfüllt immer das DB-Format", () => {
    for (const name of ["A", "!!!", "x".repeat(80), "Café Été", "  Team  42  "]) {
      expect(slugify(name)).toMatch(SLUG);
    }
  });

  it("withSuffix bleibt im Format", () => {
    expect(withSuffix("x".repeat(48), "a1b2")).toMatch(SLUG);
    expect(withSuffix("team", "a1b2")).toBe("team-a1b2");
  });
});
