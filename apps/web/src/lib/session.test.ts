import { describe, expect, it, vi } from "vitest";

const getSessionMock = vi.fn();
const hasPasswordMock = vi.fn();
vi.mock("./auth", () => ({ auth: { api: { getSession: () => getSessionMock() } } }));
vi.mock("./db", () => ({ db: {} }));
vi.mock("next/headers", () => ({
  headers: async () => new Headers(),
  cookies: async () => ({ toString: () => "" }),
}));
vi.mock("@wytboard/db", () => ({
  userHasPassword: (_db: unknown, id: string) => hasPasswordMock(id),
}));
vi.mock("next/navigation", () => ({
  redirect: (url: string) => {
    throw new Error(`REDIRECT ${url}`);
  },
}));
const { requireUser, safeNext, setPasswordPath } = await import("./session");

describe("safeNext", () => {
  it("erlaubt relative Pfade", () => {
    expect(safeNext("/w/team")).toBe("/w/team");
  });

  it("verwirft fremde und protokoll-relative Ziele", () => {
    expect(safeNext("https://evil.example")).toBe("/");
    expect(safeNext("//evil.example")).toBe("/");
    expect(safeNext("/\\evil.example")).toBe("/");
    expect(safeNext(null)).toBe("/");
  });
});

describe("setPasswordPath", () => {
  it("hängt nur sichere Rücksprungziele an", () => {
    expect(setPasswordPath()).toBe("/passwort-festlegen");
    expect(setPasswordPath("/invite/abc")).toBe("/passwort-festlegen?next=%2Finvite%2Fabc");
    expect(setPasswordPath("//evil.example")).toBe("/passwort-festlegen");
  });
});

describe("requireUser", () => {
  it("ohne Sitzung zum Login", async () => {
    getSessionMock.mockResolvedValueOnce(null);
    await expect(requireUser("/w/team")).rejects.toThrow("REDIRECT /login?next=%2Fw%2Fteam");
  });

  it("ohne Passwort zuerst „Passwort festlegen“ – serverseitig, vor jeder App-Seite", async () => {
    getSessionMock.mockResolvedValueOnce({ user: { id: "u-ohne" } });
    hasPasswordMock.mockResolvedValueOnce(false);
    await expect(requireUser("/w/team")).rejects.toThrow(
      "REDIRECT /passwort-festlegen?next=%2Fw%2Fteam",
    );
  });

  it("mit Passwort durch", async () => {
    getSessionMock.mockResolvedValueOnce({ user: { id: "u-mit" } });
    hasPasswordMock.mockResolvedValueOnce(true);
    await expect(requireUser()).resolves.toEqual({ id: "u-mit" });
  });
});
