/** Ergebnis des Parsers: ein Diagramm oder ein Fehler mit Zeile (für die Meldung in der Web-App). */
export type ParseResult =
  | {
      ok: true;
      diagram: Diagram;
      /** Zeilen, die bewusst übergangen wurden (Styles, Klicks …) */
      ignored: number;
    }
  | { ok: false; error: ParseError };

/** Fehlercodes – die Texte dazu stehen in der Web-App (i18n). */
export type ParseErrorCode =
  "empty" | "tooLong" | "unknownType" | "syntax" | "tooMany" | "unclosed";

export interface ParseError {
  code: ParseErrorCode;
  /** 1-basierte Zeile im Quelltext, falls bekannt */
  line?: number;
}

export type Diagram = Flowchart | Sequence;

export type Direction = "TD" | "BT" | "LR" | "RL";
export type NodeShape = "rect" | "ellipse" | "diamond";

export interface FlowNode {
  id: string;
  label: string;
  shape: NodeShape;
}

export interface FlowEdge {
  from: string;
  to: string;
  label?: string;
  dash: boolean;
  thick: boolean;
  startHead: boolean;
  endHead: boolean;
}

export interface Subgraph {
  id: string;
  title: string;
  nodes: string[];
}

export interface Flowchart {
  type: "flowchart";
  direction: Direction;
  nodes: FlowNode[];
  edges: FlowEdge[];
  subgraphs: Subgraph[];
}

export interface Participant {
  id: string;
  label: string;
  actor: boolean;
}

export type SequenceItem =
  | {
      kind: "message";
      from: string;
      to: string;
      text: string;
      dash: boolean;
      head: "arrow" | "none" | "cross";
    }
  | { kind: "note"; over: string[]; side: "left" | "right" | "over"; text: string }
  | { kind: "blockStart"; block: string; label: string }
  | { kind: "blockElse"; label: string }
  | { kind: "blockEnd" };

export interface Sequence {
  type: "sequence";
  participants: Participant[];
  items: SequenceItem[];
}
