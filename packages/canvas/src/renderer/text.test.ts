import { describe, expect, it } from "vitest";
import { LINE_HEIGHT, fitText, layoutText, wrapText, type Measure } from "./text.js";

/** Attrappe: jedes Zeichen ist halb so breit wie die Schriftgröße. */
const measure: Measure = (text, size) => text.length * size * 0.5;

describe("Zeilenumbruch", () => {
  it("bricht an Leerzeichen, wenn die Zeile zu breit wird", () => {
    // 10px Schrift → 5px je Zeichen; 50px = 10 Zeichen pro Zeile
    expect(wrapText("eins zwei drei vier", 50, 10, measure)).toEqual(["eins zwei", "drei vier"]);
  });

  it("hält harte Zeilenumbrüche und leere Zeilen", () => {
    expect(wrapText("a\n\nb", 100, 10, measure)).toEqual(["a", "", "b"]);
  });

  it("trennt zu lange Wörter zeichenweise", () => {
    expect(wrapText("abcdefghijkl", 25, 10, measure)).toEqual(["abcde", "fghij", "kl"]);
  });

  it("bricht ohne Breitenlimit nur an \\n", () => {
    expect(wrapText("ein langer satz\nzwei", Infinity, 10, measure)).toEqual([
      "ein langer satz",
      "zwei",
    ]);
  });

  it("misst Breite und Höhe", () => {
    const l = layoutText("ab\nabcd", Infinity, 10, measure);
    expect(l.width).toBe(20);
    expect(l.height).toBeCloseTo(2 * 10 * LINE_HEIGHT);
  });
});

describe("Sticky-Schriftgröße", () => {
  it("kurzer Text bekommt die Maximalgröße", () => {
    expect(fitText("Hi", 160, 160, measure).fontSize).toBe(40);
  });

  it("langer Text wird kleiner, passt aber in den Rahmen", () => {
    const text = "Das ist eine recht lange Notiz mit vielen Wörtern darin ".repeat(3);
    const l = fitText(text, 160, 160, measure);
    expect(l.fontSize).toBeLessThan(20);
    expect(l.height).toBeLessThanOrEqual(160);
    expect(l.width).toBeLessThanOrEqual(160);
  });

  it("nimmt lieber eine kleinere Schrift, als ein Wort zu trennen", () => {
    // „Pairing“ (7 Zeichen) passt bei 40px nicht in 128px Breite – zwei Zeilen hätten Platz
    const l = fitText("Pairing", 128, 128, measure);
    expect(l.lines).toEqual(["Pairing"]);
    expect(l.fontSize).toBe(36);
  });

  it("trennt nur, wenn ein Wort selbst bei Mindestgröße zu lang ist", () => {
    const l = fitText("x".repeat(60), 100, 100, measure);
    expect(l.lines.length).toBeGreaterThan(1);
  });

  it("fällt bei zu viel Text auf die Mindestgröße zurück", () => {
    expect(fitText("x ".repeat(5000), 50, 50, measure).fontSize).toBe(6);
  });
});
