import { beforeEach, describe, expect, it, vi } from "vitest";

const getSessionMock = vi.fn();
const requireUserMock = vi.fn();
vi.mock("./env", () => ({ env: { SUPERADMIN_EMAILS: ["ops@betreiber.test"] } }));
vi.mock("./session", () => ({
  getSession: () => getSessionMock(),
  requireUser: (next?: string) => requireUserMock(next),
}));
vi.mock("next/navigation", () => ({
  notFound: () => {
    throw new Error("NOT_FOUND");
  },
}));
const { isSuperadminEmail, requireSuperadmin } = await import("./superadmin");

const session = (email: string, emailVerified = true) => ({
  user: { id: "u1", email, emailVerified },
});

describe("isSuperadminEmail", () => {
  it("vergleicht ohne Groß-/Kleinschreibung und Leerzeichen", () => {
    expect(isSuperadminEmail(" OPS@Betreiber.test ")).toBe(true);
    expect(isSuperadminEmail("ops@betreiber.test.evil")).toBe(false);
    expect(isSuperadminEmail("jemand@firma.test")).toBe(false);
    expect(isSuperadminEmail(null)).toBe(false);
  });

  it("leere Liste lässt niemanden durch", () => {
    expect(isSuperadminEmail("ops@betreiber.test", [])).toBe(false);
  });
});

describe("requireSuperadmin", () => {
  beforeEach(() => {
    getSessionMock.mockReset();
    requireUserMock.mockReset().mockResolvedValue({ id: "u1" });
  });

  it("Abgemeldete bekommen 404 – keine Weiterleitung zum Login", async () => {
    getSessionMock.mockResolvedValue(null);
    await expect(requireSuperadmin()).rejects.toThrow("NOT_FOUND");
    expect(requireUserMock).not.toHaveBeenCalled();
  });

  it("andere Personen bekommen 404", async () => {
    getSessionMock.mockResolvedValue(session("kundin@firma.test"));
    await expect(requireSuperadmin()).rejects.toThrow("NOT_FOUND");
  });

  it("unbestätigte Adresse bekommt 404", async () => {
    getSessionMock.mockResolvedValue(session("ops@betreiber.test", false));
    await expect(requireSuperadmin()).rejects.toThrow("NOT_FOUND");
  });

  it("Betreiber kommt durch, die Passwort-Pflicht gilt weiter", async () => {
    getSessionMock.mockResolvedValue(session("Ops@Betreiber.test"));
    await expect(requireSuperadmin()).resolves.toEqual({ id: "u1" });
    expect(requireUserMock).toHaveBeenCalledWith("/admin");
  });
});
