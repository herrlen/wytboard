import { describe, expect, it } from "vitest";
import { localeCookieDomain } from "./locale-cookie";

describe("localeCookieDomain", () => {
  it("teilt das Cookie zwischen Marketing- und App-Domain", () => {
    expect(localeCookieDomain("https://app.wytboard.com", "https://wytboard.com")).toBe(
      "wytboard.com",
    );
  });

  it("findet die gemeinsame Eltern-Domain auch bei zwei Subdomains", () => {
    expect(
      localeCookieDomain("https://app.staging.wytboard.com", "https://www.staging.wytboard.com"),
    ).toBe("staging.wytboard.com");
  });

  it("setzt lokal und ohne gemeinsame Domain kein Domain-Attribut", () => {
    expect(
      localeCookieDomain("http://app.localhost:3000", "http://localhost:3000"),
    ).toBeUndefined();
    expect(localeCookieDomain("http://127.0.0.1:3001", "http://127.0.0.1:3000")).toBeUndefined();
    expect(localeCookieDomain("https://app.example.org", "https://wytboard.com")).toBeUndefined();
  });
});
