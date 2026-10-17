import { describe, expect, it } from "vitest";
import { readBody, readJson, TOO_LARGE, tooLarge } from "./body";

/** Anfrage ohne Content-Length (wie bei Chunked Encoding) aus einzelnen Stücken */
function chunked(parts: string[]): Request {
  const encoder = new TextEncoder();
  const stream = new ReadableStream<Uint8Array>({
    start(controller) {
      for (const part of parts) controller.enqueue(encoder.encode(part));
      controller.close();
    },
  });
  return new Request("http://x/", { method: "POST", body: stream, duplex: "half" } as RequestInit);
}

describe("Body mit Größengrenze", () => {
  it("liest kleine Bodies vollständig", async () => {
    const bytes = await readBody(chunked(["ab", "cd"]), 4);
    expect(new TextDecoder().decode(bytes!)).toBe("abcd");
  });

  it("bricht ohne Content-Length ab, sobald die Grenze überschritten ist", async () => {
    expect(await readBody(chunked(["abc", "def"]), 5)).toBeNull();
  });

  it("prüft Content-Length vorab", async () => {
    const request = new Request("http://x/", {
      method: "POST",
      body: "x".repeat(10),
      headers: { "content-length": "10" },
    });
    expect(tooLarge(request, 5)).toBe(true);
    expect(await readBody(request, 5)).toBeNull();
  });

  it("JSON: zu groß, kaputt oder geparst", async () => {
    expect(await readJson(chunked(['{"a":', "1}"]), 100)).toEqual({ a: 1 });
    expect(await readJson(chunked(["{kaputt"]), 100)).toBeNull();
    expect(await readJson(chunked(['{"a":"', "x".repeat(200), '"}']), 100)).toBe(TOO_LARGE);
  });
});
