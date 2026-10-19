import { describe, expect, it } from "vitest";
import { TECH_LIMITS } from "@wytboard/shared";
import { consentRedirectUri, redirectTrust, sanitizeClientName } from "./oauth-client-trust";

describe("redirectTrust", () => {
  it("kennt nur die Hosts von Anthropic über https ohne Port", () => {
    expect(redirectTrust("https://claude.ai/api/mcp/auth_callback")).toEqual({
      host: "claude.ai",
      kind: "known",
    });
    expect(redirectTrust("https://claude.com/x")?.kind).toBe("known");
    expect(redirectTrust("http://claude.ai/x")?.kind).toBe("unknown");
    expect(redirectTrust("https://claude.ai:444/x")?.kind).toBe("unknown");
    expect(redirectTrust("https://claude.ai.evil.example/x")).toEqual({
      host: "claude.ai.evil.example",
      kind: "unknown",
    });
  });

  it("Loopback und App-Links", () => {
    expect(redirectTrust("http://localhost:6274/callback")).toEqual({
      host: "localhost:6274",
      kind: "loopback",
    });
    expect(redirectTrust("cursor://anysphere.cursor/mcp")).toEqual({
      host: "cursor://anysphere.cursor",
      kind: "unknown",
    });
    expect(redirectTrust("kaputt")).toBeNull();
    expect(redirectTrust(null)).toBeNull();
  });
});

describe("consentRedirectUri", () => {
  it("nur registrierte Adressen, ohne Angabe die einzige", () => {
    expect(consentRedirectUri("https://a/x", ["https://a/x"])).toBe("https://a/x");
    expect(consentRedirectUri("https://b/x", ["https://a/x"])).toBeNull();
    expect(consentRedirectUri(null, ["https://a/x"])).toBe("https://a/x");
    expect(consentRedirectUri(null, ["https://a/x", "https://b/x"])).toBeNull();
  });
});

describe("sanitizeClientName", () => {
  it("entfernt Steuer- und Richtungszeichen und kürzt", () => {
    expect(sanitizeClientName("  Claude‮\n  Desktop ")).toBe("Claude Desktop");
    expect(sanitizeClientName("")).toBeUndefined();
    expect(sanitizeClientName(42)).toBeUndefined();
    const long = sanitizeClientName("x".repeat(500))!;
    expect(Array.from(long)).toHaveLength(TECH_LIMITS.oauthClientNameMaxLength);
    expect(long.endsWith("…")).toBe(true);
  });
});
