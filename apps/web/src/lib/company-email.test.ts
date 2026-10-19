import { describe, expect, it, vi } from "vitest";

vi.mock("./env", () => ({
  env: { SUPERADMIN_EMAILS: ["len@gmail.com"], TESTER_EMAILS: ["tester@web.de"] },
}));
const { allowsNewAccount, isExemptEmail } = await import("./company-email");

describe("allowsNewAccount", () => {
  it("Firmen-Adressen ja, Freemail nein", () => {
    expect(allowsNewAccount("anna@firma.de")).toBe(true);
    expect(allowsNewAccount("anna@gmail.com")).toBe(false);
    expect(allowsNewAccount("anna@mail.gmx.de")).toBe(false);
    expect(allowsNewAccount("kaputt")).toBe(false);
  });

  it("Betreiber und Test-Konten aus der Env sind ausgenommen", () => {
    expect(allowsNewAccount(" Len@Gmail.com ")).toBe(true);
    expect(allowsNewAccount("tester@web.de")).toBe(true);
    expect(allowsNewAccount("andere@web.de")).toBe(false);
  });

  it("leere Listen nehmen niemanden aus", () => {
    const none = { superadmins: [], testers: [] };
    expect(isExemptEmail("len@gmail.com", none)).toBe(false);
    expect(allowsNewAccount("len@gmail.com", none)).toBe(false);
  });
});
