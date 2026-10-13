import { describe, expect, it } from "vitest";
import { buildPdf, pageSize, PDF_MAX_SIDE } from "./pdf.js";

const decoder = new TextDecoder("latin1");

describe("PDF-Export", () => {
  it("schreibt gültige Struktur mit Seiten, Bildern und Inhaltsverzeichnis", () => {
    const jpeg = new Uint8Array([0xff, 0xd8, 0xff, 0xd9]);
    const pdf = buildPdf(
      [
        { width: 600, height: 337.5, jpeg, pixelWidth: 1600, pixelHeight: 900, title: "Größe" },
        { width: 300, height: 300, jpeg, pixelWidth: 400, pixelHeight: 400, title: "B" },
      ],
      { title: "Board" },
    );
    const text = decoder.decode(pdf);
    expect(text.startsWith("%PDF-1.4")).toBe(true);
    expect(text.trimEnd().endsWith("%%EOF")).toBe(true);
    expect(text).toContain("/Count 2 /Kids [5 0 R 9 0 R]");
    expect(text).toContain("/MediaBox [0 0 600 337.5]");
    expect(text).toContain("/Filter /DCTDecode");
    // „Größe“ als UTF-16BE
    expect(text).toContain("<FEFF0047007200F600DF0065>");

    // Jeder Eintrag der Querverweistabelle zeigt auf „<id> 0 obj“
    const xrefAt = Number(/startxref\n(\d+)/.exec(text)![1]);
    expect(text.slice(xrefAt, xrefAt + 4)).toBe("xref");
    const entries = text.slice(xrefAt).split("\n").slice(3);
    const size = Number(/\/Size (\d+)/.exec(text)![1]);
    for (let id = 1; id < size; id++) {
      const offset = Number(entries[id - 1]!.slice(0, 10));
      expect(text.slice(offset, offset + `${id} 0 obj`.length)).toBe(`${id} 0 obj`);
    }
  });

  it("rechnet Pixel in Punkt um und begrenzt die Seitengröße", () => {
    expect(pageSize(800, 450)).toEqual({ width: 600, height: 337.5 });
    const big = pageSize(100_000, 50_000);
    expect(big.width).toBe(PDF_MAX_SIDE);
    expect(big.height).toBe(PDF_MAX_SIDE / 2);
  });
});
