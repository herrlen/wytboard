import { describe, expect, it } from "vitest";
import { canEditBoard, effectiveBoardRole, hasBoardRole } from "./roles.js";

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

  it("effektive Board-Rolle: Workspace-Standard, überschrieben durch board_member", () => {
    expect(effectiveBoardRole("member")).toBe("editor");
    expect(effectiveBoardRole("guest")).toBe("viewer");
    expect(effectiveBoardRole("admin")).toBe("owner");
    expect(effectiveBoardRole("member", "viewer")).toBe("viewer");
    expect(effectiveBoardRole("guest", "editor")).toBe("editor");
    // Owner/Admin können nicht herabgestuft werden
    expect(effectiveBoardRole("owner", "viewer")).toBe("owner");
  });
});
