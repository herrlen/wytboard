import { describe, expect, it } from "vitest";
import { cameraForView, viewOfCamera } from "./presence.js";

describe("Präsenz: Folgen-Modus", () => {
  it("zeigt dieselbe Mitte bei unterschiedlicher Fenstergröße", () => {
    const leader = { x: 100, y: 50, z: 2 };
    const view = viewOfCamera(leader, 1200, 800);
    expect(view).toEqual({ x: 400, y: 250, z: 2 });
    const follower = cameraForView(view, 600, 400);
    expect(viewOfCamera(follower, 600, 400)).toEqual(view);
  });
});
