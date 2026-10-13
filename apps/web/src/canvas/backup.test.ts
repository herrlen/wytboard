import { describe, expect, it } from "vitest";
import { dataUrlToFile, parseBackup } from "./backup-format";

const sticky = {
  id: "s1",
  type: "sticky",
  x: 0,
  y: 0,
  w: 200,
  h: 200,
  rotation: 0,
  index: "a0",
  color: "yellow",
  text: "Hallo",
};

describe("JSON-Backup", () => {
  it("liest gültige Dateien und weist kaputte ab", () => {
    const ok = parseBackup(
      JSON.stringify({ format: "wytboard", version: 1, title: "B", shapes: [sticky], assets: {} }),
    );
    expect(ok?.shapes).toHaveLength(1);
    expect(parseBackup("{kein json")).toBeNull();
    expect(
      parseBackup(JSON.stringify({ format: "miro", version: 1, shapes: [sticky] })),
    ).toBeNull();
    expect(
      parseBackup(JSON.stringify({ format: "wytboard", version: 1, shapes: [{ id: "x" }] })),
    ).toBeNull();
    expect(
      parseBackup(
        JSON.stringify({
          format: "wytboard",
          version: 1,
          shapes: [sticky],
          assets: { "not-a-uuid": "data:image/png;base64,AA==" },
        }),
      ),
    ).toBeNull();
  });

  it("wandelt nur erlaubte Bildtypen zurück", () => {
    const png = dataUrlToFile("data:image/png;base64,iVBORw0KGgo=", "a");
    expect(png?.type).toBe("image/png");
    expect(png?.size).toBe(8);
    expect(dataUrlToFile("data:image/svg+xml;base64,PHN2Zz4=", "b")).toBeNull();
    expect(dataUrlToFile("data:text/html,<script>", "c")).toBeNull();
  });
});
