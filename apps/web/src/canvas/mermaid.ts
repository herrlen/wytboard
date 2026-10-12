import type { Editor } from "@wytboard/canvas";
import { mermaidToShapes, type ParseError } from "@wytboard/mermaid";
import { t } from "@/i18n";

export type MermaidImport = { ok: true; message: string } | { ok: false; message: string };

function errorText(error: ParseError): string {
  const text = t(`board.mermaid.errors.${error.code}`);
  return error.line ? t("board.mermaid.errors.atLine", { line: error.line, text }) : text;
}

/** Mermaid-Text in Formen umwandeln und mittig einfügen; Meldung für die Oberfläche. */
export function importMermaid(editor: Editor, source: string): MermaidImport {
  const result = mermaidToShapes(source, editor.measureText);
  if (!result.ok) return { ok: false, message: errorText(result.error) };
  const ids = editor.insertShapes(result.shapes);
  if (ids.length === 0) return { ok: false, message: t("board.mermaid.errors.empty") };
  const message =
    result.ignored > 0
      ? t("board.mermaid.insertedIgnored", { n: result.ignored })
      : t("board.mermaid.inserted");
  return { ok: true, message };
}
