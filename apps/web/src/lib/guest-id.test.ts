import { describe, expect, it } from "vitest";
import { newGuestId, signGuestId, verifyGuestId } from "./guest-id";

const SECRET = "guest-test-secret-guest-test-secret-x";

describe("Gast-Kennung", () => {
  it("vergibt zufällige Kennungen im bekannten Format", () => {
    const a = newGuestId();
    expect(a).toMatch(/^[a-z0-9]{16}$/);
    expect(newGuestId()).not.toBe(a);
  });

  it("nimmt nur selbst signierte Kennungen an", () => {
    const id = newGuestId();
    const cookie = signGuestId(id, SECRET);
    expect(verifyGuestId(cookie, SECRET)).toBe(id);
    expect(verifyGuestId(cookie, `${SECRET}-anders`)).toBeNull();
    // Selbst gewählte Kennung mit fremder Signatur
    const [, sig] = cookie.split(".");
    expect(verifyGuestId(`aaaaaaaaaaaaaaaa.${sig}`, SECRET)).toBeNull();
    expect(verifyGuestId(id, SECRET)).toBeNull();
    expect(verifyGuestId(`${cookie}.x`, SECRET)).toBeNull();
    expect(verifyGuestId(undefined, SECRET)).toBeNull();
  });
});
