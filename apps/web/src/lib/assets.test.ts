import { describe, expect, it, vi } from "vitest";

vi.mock("./env", () => ({ env: { ASSETS_DIR: "/data/assets" } }));
const { assetRelativePath, resolveAssetPath, sniffImage } = await import("./assets");

const ws = "6f1c7d4e-3b9a-4f5e-8c1d-2a3b4c5d6e7f";
const board = "0b6a5b4c-1d2e-4f3a-9b8c-7d6e5f4a3b2c";

describe("sniffImage", () => {
  it("erkennt erlaubte Bildtypen an den ersten Bytes", () => {
    expect(sniffImage(new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0]))).toBe(
      "image/png",
    );
    expect(sniffImage(new Uint8Array([0xff, 0xd8, 0xff, 0xe0]))).toBe("image/jpeg");
    expect(sniffImage(new TextEncoder().encode("GIF89a..."))).toBe("image/gif");
    expect(sniffImage(new TextEncoder().encode("RIFF\0\0\0\0WEBPVP8 "))).toBe("image/webp");
  });

  it("weist SVG, HTML und Unbekanntes ab", () => {
    expect(
      sniffImage(new TextEncoder().encode("<svg xmlns='http://www.w3.org/2000/svg'>")),
    ).toBeNull();
    expect(sniffImage(new TextEncoder().encode("<html><script>"))).toBeNull();
    expect(sniffImage(new Uint8Array([]))).toBeNull();
  });
});

describe("Asset-Pfade", () => {
  it("baut Pfade nur aus UUIDs und festen Endungen", () => {
    expect(assetRelativePath(ws, board, "abc-123", "png")).toBe(`${ws}/${board}/abc-123.png`);
    expect(() => assetRelativePath("../etc", board, "x", "png")).toThrow();
    expect(() => assetRelativePath(ws, board, "../../passwd", "png")).toThrow();
    expect(() => assetRelativePath(ws, board, "x", "p/ng")).toThrow();
  });

  it("bleibt unterhalb von ASSETS_DIR", () => {
    expect(resolveAssetPath(`${ws}/x.png`)).toBe(`/data/assets/${ws}/x.png`);
    expect(() => resolveAssetPath("../etc/passwd")).toThrow();
    expect(() => resolveAssetPath("/etc/passwd")).toThrow();
  });
});
