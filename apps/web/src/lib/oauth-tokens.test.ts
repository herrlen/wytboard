import { describe, expect, it } from "vitest";
import { withoutOAuthTokens } from "./oauth-tokens";

describe("Fremd-Tokens", () => {
  it("speichert keine Google-Tokens", () => {
    const stored = withoutOAuthTokens({
      providerId: "google",
      accountId: "123",
      accessToken: "ya29.x",
      refreshToken: "1//x",
      idToken: "eyJ.x.y",
      scope: "openid email",
    });
    expect(stored).toEqual({
      providerId: "google",
      accountId: "123",
      accessToken: null,
      refreshToken: null,
      idToken: null,
      scope: "openid email",
    });
  });

  it("lässt andere Felder und Teil-Updates unverändert", () => {
    expect(withoutOAuthTokens({ password: "$argon2id$…" })).toEqual({ password: "$argon2id$…" });
  });
});
