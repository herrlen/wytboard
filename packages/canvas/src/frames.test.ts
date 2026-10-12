import { describe, expect, it } from "vitest";
import { frame, sticky } from "./__fixtures__/shapes.js";
import { frameEntries, framesInReadingOrder } from "./frames.js";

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
});
