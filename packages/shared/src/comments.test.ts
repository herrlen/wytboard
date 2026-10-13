import { describe, expect, it } from "vitest";
import { createCommentSchema, mentionParts, mentionText, parseMentions } from "./comments.js";

describe("Kommentare", () => {
  it("liest Erwähnungen ohne Doppelte", () => {
    const body = "Hallo @[Bea Berg](u1) und @[Len](u2), @[Bea Berg](u1)!";
    expect(parseMentions(body)).toEqual(["u1", "u2"]);
    expect(mentionText(body)).toBe("Hallo @Bea Berg und @Len, @Bea Berg!");
    expect(mentionParts("a @[B](u1) c")).toEqual([
      { text: "a " },
      { text: "@B", mention: "u1" },
      { text: " c" },
    ]);
    expect(parseMentions("@[kaputt](a b) mail@example.com")).toEqual([]);
  });

  it("prüft Eingaben", () => {
    expect(createCommentSchema.safeParse({ x: 1, y: 2, body: "  " }).success).toBe(false);
    expect(createCommentSchema.safeParse({ x: 1, y: 2, body: "ok" }).success).toBe(true);
    expect(createCommentSchema.safeParse({ x: Infinity, y: 2, body: "ok" }).success).toBe(false);
  });
});
