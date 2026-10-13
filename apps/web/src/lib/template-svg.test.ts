import { TEMPLATES } from "@wytboard/templates";
import { describe, expect, it } from "vitest";
import { templateSvg, varsToStyle } from "./template-svg";

describe("Vorlagen-Vorschau als SVG (Server)", () => {
  it("rendert jede Startvorlage ohne Browser, nur mit Design-Tokens", () => {
    for (const t of TEMPLATES) {
      const svg = templateSvg(t.slug);
      expect(svg, t.slug).toMatch(/^<svg /);
      expect(svg).not.toMatch(/#[0-9a-f]{3,8}\b/i);
      expect(svg).not.toMatch(/ (fill|stroke)="var\(/);
      expect(svg).toContain("var(--color-");
    }
    expect(templateSvg("gibt-es-nicht")).toBeNull();
  });

  it("verschiebt Variablen in ein einziges style-Attribut", () => {
    expect(varsToStyle('<path d="M0" fill="var(--a)" stroke="var(--b)"/>')).toBe(
      '<path d="M0" style="fill:var(--a);stroke:var(--b)"/>',
    );
    expect(varsToStyle('<text style="font:1px x" fill="var(--a)">x</text>')).toBe(
      '<text style="font:1px x;fill:var(--a)">x</text>',
    );
  });
});
