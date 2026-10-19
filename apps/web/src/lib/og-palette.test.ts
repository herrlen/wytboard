import { readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { OG_PALETTE } from "./og-palette";

describe("OG_PALETTE", () => {
  it("entspricht den hellen Design-Tokens", () => {
    const css = readFileSync(path.resolve(import.meta.dirname, "../styles/tokens.css"), "utf8");
    // Nur der erste :root-Block (hell); der dunkle Block überschreibt einzelne Werte.
    const light = css.slice(css.indexOf(":root"), css.indexOf("}", css.indexOf(":root")));
    for (const [name, value] of Object.entries(OG_PALETTE)) {
      const match = new RegExp(`--color-${name}:\\s*([^;]+);`).exec(light);
      expect(match?.[1]?.trim(), name).toBe(value);
    }
  });
});
