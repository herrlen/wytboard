import { describe, expect, it } from "vitest";
import { frame, sticky } from "./__fixtures__/shapes.js";
import { frameEntries, framesInOrder, framesInReadingOrder, reorderFrames } from "./frames.js";

describe("Frame-Liste", () => {
  it("sortiert zeilenweise, auch wenn Frames einer Zeile leicht versetzt sind", () => {
    const frames = [
      frame({ id: "c", x: 0, y: 500, h: 400 }),
      frame({ id: "b", x: 900, y: 30, h: 400 }),
      frame({ id: "a", x: 0, y: 0, h: 400 }),
      frame({ id: "d", x: 900, y: 480, h: 400 }),
    ];
    expect(framesInReadingOrder(frames).map((f) => f.id)).toEqual(["a", "b", "c", "d"]);
  });

  it("zählt direkt enthaltene Formen", () => {
    const entries = frameEntries([
      frame({ id: "f", name: "Ideen" }),
      sticky({ id: "s1", parentId: "f" }),
      sticky({ id: "s2", parentId: "f" }),
      sticky({ id: "s3" }),
    ]);
    expect(entries).toEqual([{ id: "f", name: "Ideen", count: 2 }]);
  });

  it("eigene Reihenfolge zuerst, neue Frames danach in Lesereihenfolge", () => {
    const frames = [
      frame({ id: "a", x: 0, y: 0 }),
      frame({ id: "b", x: 900, y: 0 }),
      frame({ id: "c", x: 0, y: 900, order: "a1" }),
      frame({ id: "d", x: 900, y: 900, order: "a0" }),
    ];
    expect(framesInOrder(frames).map((f) => f.id)).toEqual(["d", "c", "a", "b"]);
  });

  it("verschiebt einen Frame und vergibt allen eine Reihenfolge", () => {
    const frames = ["a", "b", "c"].map((id, i) => frame({ id, x: i * 900, y: 0 }));
    const patches = reorderFrames(["a", "b", "c"], "c", 0);
    expect(patches.map((p) => p.id)).toEqual(["c", "a", "b"]);
    const next = frames.map((f) => ({ ...f, order: patches.find((p) => p.id === f.id)!.order }));
    expect(framesInOrder(next).map((f) => f.id)).toEqual(["c", "a", "b"]);
    expect(reorderFrames(["a", "b", "c"], "a", 99).map((p) => p.id)).toEqual(["b", "c", "a"]);
    expect(reorderFrames(["a"], "x", 0)).toEqual([]);
  });
});
