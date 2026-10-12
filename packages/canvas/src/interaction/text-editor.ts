import { LINE_HEIGHT } from "../renderer/text.js";

/** Lage und Aussehen des Eingabefelds in Bildschirmpixeln (Rahmen ungedreht, Drehung um die Mitte). */
export interface TextEditorStyle {
  left: number;
  top: number;
  width: number;
  height: number;
  rotation: number;
  fontSize: number;
  fontFamily: string;
  fontWeight?: number;
  color: string;
  align: "left" | "center";
  padding: [top: number, right: number, bottom: number, left: number];
  /** Kein Zeilenumbruch (Text mit Autobreite, Frame-Namen) */
  noWrap: boolean;
  /** Hintergrund (z. B. Pfeil-Beschriftung über der Linie); sonst transparent */
  background?: string;
}

export interface TextEditorHandlers {
  input(text: string): void;
  commit(): void;
  /** Tab gedrückt; true = behandelt (sonst bleibt das Standardverhalten) */
  tab?(shift: boolean): boolean;
  /** Enter ohne Umschalt gedrückt; true = behandelt (sonst Zeilenumbruch) */
  enter?(): boolean;
}

/**
 * Text-Overlay: ein <textarea>, das exakt über der bearbeiteten Form liegt. Einziger DOM-Teil der
 * Engine außer dem Canvas (CLAUDE.md, Regel 4). Zeilenhöhe und Schrift entsprechen dem Renderer,
 * damit der Text beim Umschalten nicht springt.
 */
export class TextEditor {
  private el: HTMLTextAreaElement | null = null;

  constructor(
    private readonly host: HTMLElement,
    private readonly handlers: TextEditorHandlers,
    private readonly singleLine: () => boolean,
  ) {}

  get isOpen(): boolean {
    return this.el !== null;
  }

  open(text: string, style: TextEditorStyle, maxLength: number, selectAll: boolean): void {
    this.close(false);
    const el = document.createElement("textarea");
    el.value = text;
    el.maxLength = maxLength;
    el.spellcheck = true;
    el.setAttribute("data-wytboard-text-editor", "");
    Object.assign(el.style, {
      position: "absolute",
      margin: "0",
      border: "0",
      outline: "none",
      background: "transparent",
      resize: "none",
      overflow: "hidden",
      boxSizing: "border-box",
      transformOrigin: "50% 50%",
      zIndex: "1",
    } satisfies Partial<CSSStyleDeclaration>);
    el.addEventListener("input", this.onInput);
    el.addEventListener("keydown", this.onKeyDown);
    el.addEventListener("blur", this.onBlur);
    this.host.appendChild(el);
    this.el = el;
    this.position(style);
    el.focus({ preventScroll: true });
    if (selectAll) el.select();
    else el.setSelectionRange(text.length, text.length);
  }

  position(style: TextEditorStyle): void {
    const el = this.el;
    if (!el) return;
    const [pt, pr, pb, pl] = style.padding;
    Object.assign(el.style, {
      left: `${style.left}px`,
      top: `${style.top}px`,
      width: `${style.width}px`,
      height: `${style.height}px`,
      transform: style.rotation ? `rotate(${style.rotation}rad)` : "",
      font: `${style.fontWeight ?? 400} ${style.fontSize}px/${LINE_HEIGHT} ${style.fontFamily}`,
      color: style.color,
      caretColor: style.color,
      textAlign: style.align,
      padding: `${pt}px ${pr}px ${pb}px ${pl}px`,
      background: style.background ?? "transparent",
      whiteSpace: style.noWrap ? "pre" : "pre-wrap",
      overflowWrap: style.noWrap ? "normal" : "anywhere",
    } satisfies Partial<CSSStyleDeclaration>);
  }

  /** Schließt das Feld; mit `commit` wird die Bearbeitung abgeschlossen gemeldet. */
  close(commit = true): void {
    const el = this.el;
    if (!el) return;
    this.el = null;
    el.removeEventListener("input", this.onInput);
    el.removeEventListener("keydown", this.onKeyDown);
    el.removeEventListener("blur", this.onBlur);
    el.remove();
    if (commit) this.handlers.commit();
  }

  private readonly onInput = () => {
    if (this.el) this.handlers.input(this.el.value);
  };

  private readonly onKeyDown = (e: KeyboardEvent) => {
    if (e.key === "Tab" && !e.altKey && !e.metaKey && !e.ctrlKey) {
      // Immer abfangen: Tab soll den Fokus nicht aus dem Board springen lassen
      e.preventDefault();
      this.handlers.tab?.(e.shiftKey);
      return;
    }
    if (
      e.key === "Escape" ||
      (e.key === "Enter" && (this.singleLine() || e.metaKey || e.ctrlKey))
    ) {
      e.preventDefault();
      this.close();
      return;
    }
    if (e.key === "Enter" && !e.shiftKey && !e.altKey && !e.isComposing && this.handlers.enter?.())
      e.preventDefault();
  };

  private readonly onBlur = () => this.close();
}
