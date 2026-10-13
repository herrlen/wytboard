import { describe, expect, it } from "vitest";
import { decodeMentions, encodeMentions, threadsOf } from "./comments-client";

describe("Kommentare im Browser", () => {
  it("wandelt Erwähnungen hin und zurück", () => {
    const people = [
      { id: "u1", name: "Bea" },
      { id: "u2", name: "Bea Berg" },
    ];
    const body = encodeMentions("Hallo @Bea Berg und @Bea!", people);
    expect(body).toBe("Hallo @[Bea Berg](u2) und @[Bea](u1)!");
    expect(decodeMentions(body)).toEqual({
      text: "Hallo @Bea Berg und @Bea!",
      people: [people[1], people[0]],
    });
  });

  it("gruppiert Antworten zu Threads", () => {
    const base = {
      shapeId: null,
      x: 0,
      y: 0,
      body: "",
      authorName: "A",
      guest: false,
      mine: false,
      resolvedAt: null,
      createdAt: "",
      editedAt: null,
    };
    const threads = threadsOf([
      { ...base, id: "a", threadId: null },
      { ...base, id: "b", threadId: "a" },
      { ...base, id: "c", threadId: null },
      { ...base, id: "x", threadId: "fehlt" },
    ]);
    expect(threads.map((t) => [t.root.id, t.replies.map((r) => r.id)])).toEqual([
      ["a", ["b"]],
      ["c", []],
    ]);
  });
});
