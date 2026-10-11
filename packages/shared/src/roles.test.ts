import { describe, expect, it } from "vitest";
import { canEditBoard, hasBoardRole } from "./roles.js";

describe("roles", () => {
  it("Viewer und Commenter dürfen nicht bearbeiten", () => {
    expect(canEditBoard("viewer")).toBe(false);
    expect(canEditBoard("commenter")).toBe(false);
    expect(canEditBoard("editor")).toBe(true);
    expect(canEditBoard("owner")).toBe(true);
  });

  it("hasBoardRole vergleicht nach Rang", () => {
    expect(hasBoardRole("commenter", "viewer")).toBe(true);
    expect(hasBoardRole("viewer", "commenter")).toBe(false);
  });
});
