import type {
  ConnectorEnd,
  ConnectorShape,
  DiamondShape,
  DrawShape,
  EllipseShape,
  FrameShape,
  NewShape,
  RectShape,
  StickyShape,
  TextShape,
} from "../model/shape.js";

/** Testformen mit sinnvollen Standardwerten. */
export const rect = (p: Partial<RectShape> = {}): RectShape => ({
  id: "r",
  type: "rect",
  x: 0,
  y: 0,
  w: 100,
  h: 50,
  rotation: 0,
  index: "a0",
  fill: "fill",
  stroke: "stroke",
  strokeWidth: 2,
  text: "",
  fontSize: 16,
  ...p,
});

export const ellipse = (p: Partial<EllipseShape> = {}): EllipseShape => ({
  ...rect(),
  type: "ellipse",
  ...p,
});

export const diamond = (p: Partial<DiamondShape> = {}): DiamondShape => ({
  ...rect(),
  type: "diamond",
  ...p,
});

export const sticky = (p: Partial<StickyShape> = {}): StickyShape => ({
  id: "s",
  type: "sticky",
  x: 0,
  y: 0,
  w: 200,
  h: 200,
  rotation: 0,
  index: "a0",
  color: "yellow",
  text: "",
  ...p,
});

export const text = (p: Partial<TextShape> = {}): TextShape => ({
  id: "t",
  type: "text",
  x: 0,
  y: 0,
  w: 100,
  h: 40,
  rotation: 0,
  index: "a0",
  text: "Hallo",
  fontSize: 24,
  color: "stroke",
  autoWidth: true,
  ...p,
});

export const connector = (
  start: ConnectorEnd,
  end: ConnectorEnd,
  p: Partial<ConnectorShape> = {},
): ConnectorShape => ({
  id: "c",
  type: "connector",
  x: 0,
  y: 0,
  w: 0,
  h: 0,
  rotation: 0,
  index: "a0",
  start,
  end,
  stroke: "stroke",
  strokeWidth: 2,
  startHead: "none",
  endHead: "arrow",
  ...p,
});

export const draw = (p: Partial<DrawShape> = {}): DrawShape => ({
  id: "d",
  type: "draw",
  x: 0,
  y: 0,
  w: 100,
  h: 10,
  rotation: 0,
  index: "a0",
  points: [
    [0, 0, 0.5],
    [50, 10, 0.5],
    [100, 0, 0.5],
  ],
  color: "stroke",
  size: 4,
  pen: false,
  ...p,
});

export const frame = (p: Partial<FrameShape> = {}): FrameShape => ({
  id: "f",
  type: "frame",
  x: 0,
  y: 0,
  w: 400,
  h: 300,
  rotation: 0,
  index: "a0",
  name: "Frame 1",
  ...p,
});

/** Ohne ID und Index – für Board.createShape(s). */
export function strip<T extends { id: string; index: string }>(s: T): NewShape {
  const rest: Partial<T> = { ...s };
  delete rest.id;
  delete rest.index;
  return rest as unknown as NewShape;
}
