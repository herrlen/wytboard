import { describe, expect, it } from "vitest";
import { createAuthorResolver } from "./authors";

const labels = { guest: "Gast", former: "Ehemaliges Mitglied" };

describe("Autor-Namen", () => {
  it("löst Mitglieder, sich selbst und Personen online auf", () => {
    const resolve = createAuthorResolver({
      self: { id: "me", name: "Len" },
      members: { a: "Anna" },
      online: () => [{ id: "guest:x1", name: "Bea" }],
      labels,
    });
    expect(resolve("me")).toBe("Len");
    expect(resolve("a")).toBe("Anna");
    expect(resolve("guest:x1")).toBe("Bea");
    expect(resolve("guest:offline")).toBe("Gast");
    expect(resolve("weg")).toBe("Ehemaliges Mitglied");
  });

  it("verrät Gästen keine Namen von Mitgliedern, die nicht online sind", () => {
    const resolve = createAuthorResolver({
      self: { id: "guest:me", name: "Vio" },
      members: null,
      online: () => [{ id: "a", name: "Anna" }],
      labels,
    });
    expect(resolve("a")).toBe("Anna");
    expect(resolve("b")).toBeNull();
    expect(resolve("guest:other")).toBe("Gast");
  });
});
