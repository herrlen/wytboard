import { describe, expect, it } from "vitest";
import { createDb } from "./client.js";

describe("createDb", () => {
  it("erzeugt einen Client ohne sofortige Verbindung", () => {
    const db = createDb("postgres://u:p@localhost:5432/x");
    expect(typeof db.select).toBe("function");
  });
});
