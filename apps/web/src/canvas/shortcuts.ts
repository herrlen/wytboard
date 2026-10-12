import type { Editor, ToolId } from "@wytboard/canvas";
import { imageFiles } from "./images";

/** Miro-kompatible Kürzel; S wählt die zuletzt benutzte Form. */
const TOOL_KEYS: Record<string, ToolId> = {
  v: "select",
  h: "hand",
  n: "sticky",
  t: "text",
  r: "rect",
  o: "ellipse",
  d: "diamond",
  l: "connector",
  p: "draw",
  e: "eraser",
  f: "frame",
  m: "mindmap",
  k: "kanban",
};

function isTyping(target: EventTarget | null): boolean {
  if (!(target instanceof HTMLElement)) return false;
  return (
    target.isContentEditable ||
    target instanceof HTMLInputElement ||
    target instanceof HTMLTextAreaElement ||
    target instanceof HTMLSelectElement
  );
}

/**
 * Tastenkürzel und Zwischenablage für den Editor. Greift nicht, solange ein Eingabefeld
 * fokussiert ist. Gibt eine Aufräumfunktion zurück.
 */
export function bindShortcuts(
  editor: Editor,
  options: {
    onPasteImages?: (files: File[]) => void;
    onEscape?: () => void;
    /** Text, der keine Formen aus der Zwischenablage ist (z. B. Mermaid); true = übernommen */
    onPasteText?: (text: string) => boolean;
  } = {},
): () => void {
  let lastShape: ToolId = "rect";
  const onKeyDown = (e: KeyboardEvent) => {
    if (isTyping(e.target)) return;
    const mod = e.metaKey || e.ctrlKey;
    const key = e.key.toLowerCase();
    const handled = () => e.preventDefault();

    if (e.key === " ") {
      if (!e.repeat) editor.setSpacePan(true);
      return handled();
    }

    if (mod) {
      if (key === "z" && e.shiftKey) return (editor.redo(), handled());
      if (key === "z") return (editor.undo(), handled());
      if (key === "y") return (editor.redo(), handled());
      if (key === "d") return (editor.duplicateSelected(), handled());
      if (key === "a") return (editor.selectAll(), handled());
      if (key === "=" || key === "+") return (editor.zoomIn(), handled());
      if (key === "-") return (editor.zoomOut(), handled());
      if (key === "0") return (editor.resetZoom(), handled());
      if (e.key === "]")
        return (e.shiftKey ? editor.bringToFront() : editor.bringForward(), handled());
      if (e.key === "[")
        return (e.shiftKey ? editor.sendToBack() : editor.sendBackward(), handled());
      return;
    }
    if (e.altKey) return;

    if (e.key === "Delete" || e.key === "Backspace") return (editor.deleteSelected(), handled());
    // Tab am ausgewählten Sticky: Nachbar rechts, Shift+Tab darunter; am Mindmap-Knoten ein Kind
    // (sonst normale Tab-Navigation)
    if (
      e.key === "Tab" &&
      (editor.addNeighborSticky(e.shiftKey ? "down" : "right") || editor.addMindNode("child"))
    )
      return handled();
    // Enter am ausgewählten Mindmap-Knoten: Geschwister darunter
    if (e.key === "Enter" && !e.shiftKey && editor.addMindNode("sibling")) return handled();
    if (e.key === "Escape") {
      options.onEscape?.();
      editor.clearSelection();
      editor.setTool("select");
      return handled();
    }
    if (e.key === "PageUp")
      return (e.shiftKey ? editor.bringToFront() : editor.bringForward(), handled());
    if (e.key === "PageDown")
      return (e.shiftKey ? editor.sendToBack() : editor.sendBackward(), handled());
    if (e.key === "!" || (e.shiftKey && e.code === "Digit1"))
      return (editor.zoomToFit(), handled());

    const step = e.shiftKey ? 10 : 1;
    if (e.key === "ArrowLeft") return (editor.nudge(-step, 0), handled());
    if (e.key === "ArrowRight") return (editor.nudge(step, 0), handled());
    if (e.key === "ArrowUp") return (editor.nudge(0, -step), handled());
    if (e.key === "ArrowDown") return (editor.nudge(0, step), handled());

    if (key === "s" && !e.shiftKey) return (editor.setTool(lastShape), handled());
    const tool = TOOL_KEYS[key];
    if (tool === "rect" || tool === "ellipse" || tool === "diamond") lastShape = tool;
    if (tool && !e.shiftKey) return (editor.setTool(tool), handled());
  };

  const onKeyUp = (e: KeyboardEvent) => {
    if (e.key === " ") editor.setSpacePan(false);
  };
  const onBlur = () => editor.setSpacePan(false);

  const onCopy = (e: ClipboardEvent) => {
    if (isTyping(e.target)) return;
    const text = editor.copySelected();
    if (!text || !e.clipboardData) return;
    e.clipboardData.setData("text/plain", text);
    e.preventDefault();
  };
  const onCut = (e: ClipboardEvent) => {
    if (isTyping(e.target)) return;
    const text = editor.cutSelected();
    if (!text || !e.clipboardData) return;
    e.clipboardData.setData("text/plain", text);
    e.preventDefault();
  };
  const onPaste = (e: ClipboardEvent) => {
    if (isTyping(e.target)) return;
    const files = imageFiles(e.clipboardData);
    if (files.length > 0 && options.onPasteImages) {
      e.preventDefault();
      options.onPasteImages(files);
      return;
    }
    const text = e.clipboardData?.getData("text/plain");
    if (text && (editor.paste(text) || options.onPasteText?.(text))) e.preventDefault();
  };

  window.addEventListener("keydown", onKeyDown);
  window.addEventListener("keyup", onKeyUp);
  window.addEventListener("blur", onBlur);
  document.addEventListener("copy", onCopy);
  document.addEventListener("cut", onCut);
  document.addEventListener("paste", onPaste);
  return () => {
    window.removeEventListener("keydown", onKeyDown);
    window.removeEventListener("keyup", onKeyUp);
    window.removeEventListener("blur", onBlur);
    document.removeEventListener("copy", onCopy);
    document.removeEventListener("cut", onCut);
    document.removeEventListener("paste", onPaste);
  };
}
