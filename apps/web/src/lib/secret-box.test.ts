import { describe, expect, it } from "vitest";
import { open, seal } from "./secret-box";

const SECRET = "test-secret-test-secret-test-secret-xx";

describe("Verschlüsselte Geheimnisse", () => {
  it("verschlüsselt und entschlüsselt, jedes Mal anders", () => {
    const a = seal("sk-ant-geheim", SECRET, "ai-api-key");
    const b = seal("sk-ant-geheim", SECRET, "ai-api-key");
    expect(a).not.toBe(b);
    expect(a).not.toContain("geheim");
    expect(open(a, SECRET, "ai-api-key")).toBe("sk-ant-geheim");
  });

  it("lehnt falsches Secret, anderen Zweck und Manipulation ab", () => {
    const sealed = seal("sk-ant-geheim", SECRET, "ai-api-key");
    expect(open(sealed, `${SECRET}-anders`, "ai-api-key")).toBeNull();
    expect(open(sealed, SECRET, "anderer-zweck")).toBeNull();
    const body = sealed.split(".")[1]!;
    // Vorletztes Zeichen sicher ändern (das letzte kann nur Füllbits tragen)
    const changed = body.at(-2) === "A" ? "B" : "A";
    const flipped = `v1.${body.slice(0, -2)}${changed}${body.slice(-1)}`;
    expect(open(flipped, SECRET, "ai-api-key")).toBeNull();
    expect(open("kaputt", SECRET, "ai-api-key")).toBeNull();
  });
});
