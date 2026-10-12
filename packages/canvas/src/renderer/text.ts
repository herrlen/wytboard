/** Zeilenhöhe als Vielfaches der Schriftgröße – gilt für Canvas und Text-Overlay gleichermaßen. */
export const LINE_HEIGHT = 1.3;
/** Innenabstand von Stickies relativ zur Kantenlänge */
export const STICKY_PADDING = 0.1;
/** Innenabstand für Text in Rechtecken und Ellipsen (Welteinheiten) */
export const SHAPE_TEXT_PADDING = 8;
/** Innenabstand von Textfeldern (Welteinheiten) */
export const TEXT_PADDING = 4;
export const STICKY_MAX_FONT = 40;
export const STICKY_MIN_FONT = 6;

/** Breite eines Texts in einer Schriftgröße (im Browser über measureText). */
export type Measure = (text: string, fontSize: number) => number;

export interface TextLayout {
  lines: string[];
  fontSize: number;
  width: number;
  height: number;
}

function breakWord(word: string, maxWidth: number, fontSize: number, measure: Measure): string[] {
  const parts: string[] = [];
  let part = "";
  for (const ch of word) {
    if (part && measure(part + ch, fontSize) > maxWidth) {
      parts.push(part);
      part = ch;
    } else part += ch;
  }
  if (part) parts.push(part);
  return parts;
}

/**
 * Bricht Text in Zeilen um: an Zeilenumbrüchen und, falls nötig, an Leerzeichen.
 * Zu lange Wörter werden zeichenweise getrennt. `maxWidth = Infinity` bricht nur an \n.
 */
export function wrapText(
  text: string,
  maxWidth: number,
  fontSize: number,
  measure: Measure,
): string[] {
  const lines: string[] = [];
  for (const paragraph of text.split("\n")) {
    if (!Number.isFinite(maxWidth)) {
      lines.push(paragraph);
      continue;
    }
    let line = "";
    for (const word of paragraph.split(" ")) {
      const candidate = line ? `${line} ${word}` : word;
      if (measure(candidate, fontSize) <= maxWidth) {
        line = candidate;
        continue;
      }
      if (line) lines.push(line);
      if (measure(word, fontSize) <= maxWidth) {
        line = word;
      } else {
        const parts = breakWord(word, maxWidth, fontSize, measure);
        line = parts.pop() ?? "";
        lines.push(...parts);
      }
    }
    lines.push(line);
  }
  return lines;
}

export function layoutText(
  text: string,
  maxWidth: number,
  fontSize: number,
  measure: Measure,
): TextLayout {
  const lines = wrapText(text, maxWidth, fontSize, measure);
  let width = 0;
  for (const l of lines) width = Math.max(width, measure(l, fontSize));
  return { lines, fontSize, width, height: lines.length * fontSize * LINE_HEIGHT };
}

/**
 * Größte Schriftgröße (ganzzahlig), bei der der Text in width × height passt – für Stickies.
 * Binärsuche zwischen min und max.
 */
export function fitText(
  text: string,
  width: number,
  height: number,
  measure: Measure,
  max = STICKY_MAX_FONT,
  min = STICKY_MIN_FONT,
): TextLayout {
  const words = text.split(/[\s]+/).filter(Boolean);
  // Lieber kleinere Schrift als ein Wort mittendrin trennen („Pairin-g“)
  const wholeWords = (size: number) => words.every((w) => measure(w, size) <= width);
  const search = (strict: boolean): TextLayout | null => {
    const fits = (size: number) => {
      if (strict && !wholeWords(size)) return null;
      const layout = layoutText(text, width, size, measure);
      return layout.height <= height && layout.width <= width ? layout : null;
    };
    let lo = min;
    let hi = max;
    let best: TextLayout | null = null;
    while (lo <= hi) {
      const mid = Math.floor((lo + hi) / 2);
      const layout = fits(mid);
      if (layout) {
        best = layout;
        lo = mid + 1;
      } else hi = mid - 1;
    }
    return best;
  };
  return search(true) ?? search(false) ?? layoutText(text, width, min, measure);
}
