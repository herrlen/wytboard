/**
 * Schlanker PDF-Writer (Sprint 5b): eine Seite pro Bild (JPEG, DCTDecode), Seitengröße in Punkt,
 * dazu ein Inhaltsverzeichnis (Outline) mit den Frame-Namen. Ohne Abhängigkeit – das Format ist
 * für diesen Zweck überschaubar (PDF 1.4, Querverweistabelle mit Byte-Offsets).
 */

export interface PdfPage {
  /** Seitengröße in Punkt (1 pt = 1/72 Zoll) */
  width: number;
  height: number;
  /** JPEG-Daten und ihre Pixelgröße */
  jpeg: Uint8Array;
  pixelWidth: number;
  pixelHeight: number;
  /** Eintrag im Inhaltsverzeichnis */
  title?: string;
}

/** Größte Seitenkante, die PDF-Betrachter zuverlässig darstellen (200 Zoll) */
export const PDF_MAX_SIDE = 14_400;

const encoder = new TextEncoder();

/** Text als PDF-String in UTF-16BE (Hex), damit Umlaute im Inhaltsverzeichnis stimmen */
function pdfText(value: string): string {
  let hex = "FEFF";
  for (const ch of value.slice(0, 200)) {
    const code = ch.codePointAt(0)!;
    if (code > 0xffff) {
      const v = code - 0x10000;
      hex += ((0xd800 + (v >> 10)).toString(16) + (0xdc00 + (v & 0x3ff)).toString(16)).toUpperCase();
    } else hex += code.toString(16).padStart(4, "0").toUpperCase();
  }
  return `<${hex}>`;
}

const num = (v: number) => String(Math.round(v * 100) / 100);

/** Seitenmaß aus Weltpixeln: 1 px = 0,75 pt, lange Kante höchstens PDF_MAX_SIDE */
export function pageSize(width: number, height: number): { width: number; height: number } {
  let w = width * 0.75;
  let h = height * 0.75;
  const k = Math.min(1, PDF_MAX_SIDE / Math.max(w, h));
  w *= k;
  h *= k;
  return { width: Math.max(1, w), height: Math.max(1, h) };
}

export function buildPdf(pages: readonly PdfPage[], info: { title?: string } = {}): Uint8Array {
  if (pages.length === 0) throw new Error("PDF ohne Seiten");
  const chunks: Uint8Array[] = [];
  const offsets: number[] = [];
  let length = 0;
  const push = (data: Uint8Array | string) => {
    const bytes = typeof data === "string" ? encoder.encode(data) : data;
    chunks.push(bytes);
    length += bytes.byteLength;
  };
  const object = (id: number, body: string, stream?: Uint8Array) => {
    offsets[id] = length;
    if (stream) {
      push(`${id} 0 obj\n${body}\nstream\n`);
      push(stream);
      push("\nendstream\nendobj\n");
    } else push(`${id} 0 obj\n${body}\nendobj\n`);
  };

  // Nummern: 1 Katalog, 2 Seitenbaum, 3 Info, 4 Outline-Wurzel, dann je Seite 4 Objekte
  const pageId = (i: number) => 5 + i * 4;
  const contentId = (i: number) => 6 + i * 4;
  const imageId = (i: number) => 7 + i * 4;
  const outlineId = (i: number) => 8 + i * 4;
  const titled = pages.some((p) => p.title);

  push("%PDF-1.4\n%âãÏÓ\n");
  object(
    1,
    `<< /Type /Catalog /Pages 2 0 R${titled ? " /Outlines 4 0 R /PageMode /UseOutlines" : ""} >>`,
  );
  object(
    2,
    `<< /Type /Pages /Count ${pages.length} /Kids [${pages.map((_, i) => `${pageId(i)} 0 R`).join(" ")}] >>`,
  );
  object(
    3,
    `<< /Producer (wytboard)${info.title ? ` /Title ${pdfText(info.title)}` : ""} >>`,
  );
  object(
    4,
    titled
      ? `<< /Type /Outlines /First ${outlineId(0)} 0 R /Last ${outlineId(pages.length - 1)} 0 R /Count ${pages.length} >>`
      : "<< /Type /Outlines /Count 0 >>",
  );

  pages.forEach((page, i) => {
    const content = encoder.encode(
      `q ${num(page.width)} 0 0 ${num(page.height)} 0 0 cm /Im0 Do Q`,
    );
    object(
      pageId(i),
      `<< /Type /Page /Parent 2 0 R /MediaBox [0 0 ${num(page.width)} ${num(page.height)}] /Resources << /XObject << /Im0 ${imageId(i)} 0 R >> >> /Contents ${contentId(i)} 0 R >>`,
    );
    object(contentId(i), `<< /Length ${content.byteLength} >>`, content);
    object(
      imageId(i),
      `<< /Type /XObject /Subtype /Image /Width ${page.pixelWidth} /Height ${page.pixelHeight} /ColorSpace /DeviceRGB /BitsPerComponent 8 /Filter /DCTDecode /Length ${page.jpeg.byteLength} >>`,
      page.jpeg,
    );
    const links = [
      i > 0 ? `/Prev ${outlineId(i - 1)} 0 R` : "",
      i < pages.length - 1 ? `/Next ${outlineId(i + 1)} 0 R` : "",
    ].join(" ");
    object(
      outlineId(i),
      `<< /Title ${pdfText(page.title || String(i + 1))} /Parent 4 0 R ${links} /Dest [${pageId(i)} 0 R /Fit] >>`,
    );
  });

  const xref = length;
  const count = outlineId(pages.length - 1) + 1;
  let table = `xref\n0 ${count}\n0000000000 65535 f \n`;
  for (let id = 1; id < count; id++) table += `${String(offsets[id]).padStart(10, "0")} 00000 n \n`;
  push(table);
  push(`trailer\n<< /Size ${count} /Root 1 0 R /Info 3 0 R >>\nstartxref\n${xref}\n%%EOF\n`);

  const out = new Uint8Array(length);
  let at = 0;
  for (const c of chunks) {
    out.set(c, at);
    at += c.byteLength;
  }
  return out;
}
