import { createCipheriv, hkdfSync, randomBytes } from "node:crypto";
import { describe, expect, it, vi } from "vitest";

const AUTH_SECRET = "test-secret-test-secret-test-secret-xx";
vi.mock("./env", () => ({
  env: { AUTH_SECRET, ENCRYPTION_KEYS: `k1:${randomBytes(32).toString("base64")}` },
}));

const { decryptAiKey, encryptAiKey, LEGACY_AI_KEY_PURPOSE } = await import("./ai-key");

const WS_A = "6f1c7d4e-3b9a-4f5e-8c1d-2a3b4c5d6e7f";
const WS_B = "0b6a5b4c-1d2e-4f3a-9b8c-7d6e5f4a3b2c";

describe("KI-Schlüssel der Workspaces", () => {
  it("verschlüsselt mit dem aktiven Key und nur für diesen Workspace", () => {
    const sealed = encryptAiKey("sk-ant-geheim", WS_A);
    expect(sealed).toMatch(/^v1:k1:/);
    expect(decryptAiKey(sealed, WS_A)).toBe("sk-ant-geheim");
    // In einen anderen Workspace kopiert, taugt der Wert nichts
    expect(decryptAiKey(sealed, WS_B)).toBeNull();
    expect(decryptAiKey("kaputt", WS_A)).toBeNull();
  });

  it("liest Werte im Altformat (Key aus AUTH_SECRET)", () => {
    const iv = randomBytes(12);
    const key = Buffer.from(hkdfSync("sha256", AUTH_SECRET, "wytboard", LEGACY_AI_KEY_PURPOSE, 32));
    const cipher = createCipheriv("aes-256-gcm", key, iv);
    const data = Buffer.concat([cipher.update("sk-ant-alt", "utf8"), cipher.final()]);
    const legacy = `v1.${Buffer.concat([iv, cipher.getAuthTag(), data]).toString("base64url")}`;
    expect(decryptAiKey(legacy, WS_A)).toBe("sk-ant-alt");
  });
});
