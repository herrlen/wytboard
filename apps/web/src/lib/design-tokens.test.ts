import { describe, expect, it } from "vitest";
import { parseTokens, tokenValue } from "./design-tokens";

describe("Design-Tokens", () => {
  it("liest nur den ersten :root-Block, ohne Kommentare", () => {
    const tokens = parseTokens(`
      :root {
        /* Kommentar mit --color-fake: x; */
        --color-brand: rgb(1 2 3);
        --radius-ui: 10px;
      }
      @media (prefers-color-scheme: dark) { :root { --color-brand: black; } }
    `);
    expect(tokens).toEqual({ "--color-brand": "rgb(1 2 3)", "--radius-ui": "10px" });
  });

  it("findet die echten Tokens der App", () => {
    expect(tokenValue("--color-brand")).toMatch(/^#|^rgb/);
    expect(tokenValue("--color-sticky-yellow")).toBeTruthy();
    expect(() => tokenValue("--gibt-es-nicht")).toThrow();
  });
});
