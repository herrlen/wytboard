import { describe, expect, it } from "vitest";
import { signTicket, verifyTicket } from "./ticket.js";

const secret = "x".repeat(32);
const payload = {
  boardId: "0b6a5b4c-1d2e-4f3a-9b8c-7d6e5f4a3b2c",
  workspaceId: "6f1c7d4e-3b9a-4f5e-8c1d-2a3b4c5d6e7f",
  role: "editor" as const,
  sub: "user-1",
  name: "Len",
};

describe("Sync-Ticket", () => {
  it("signiert und prüft", () => {
    const t = signTicket(payload, secret);
    expect(verifyTicket(t, secret)).toMatchObject(payload);
  });

  it("bekommt bei jedem Signieren eine eigene Kennung (Einmal-Ticket)", () => {
    const now = Date.now();
    const a = verifyTicket(signTicket(payload, secret, now), secret, now);
    const b = verifyTicket(signTicket(payload, secret, now), secret, now);
    expect(a?.jti).toMatch(/^[\w-]{16,}$/);
    expect(a?.jti).not.toBe(b?.jti);
  });

  it("läuft nach 60 s ab", () => {
    const now = Date.now();
    const t = signTicket(payload, secret, now);
    expect(verifyTicket(t, secret, now + 59_000)).not.toBeNull();
    expect(verifyTicket(t, secret, now + 61_000)).toBeNull();
  });

  it("weist falsches Secret und Manipulation ab", () => {
    const t = signTicket(payload, secret);
    expect(verifyTicket(t, "y".repeat(32))).toBeNull();
    const [h, , s] = t.split(".");
    const forged = Buffer.from(JSON.stringify({ ...payload, role: "owner", exp: 9e9 })).toString(
      "base64url",
    );
    expect(verifyTicket(`${h}.${forged}.${s}`, secret)).toBeNull();
    expect(verifyTicket("kaputt", secret)).toBeNull();
    expect(verifyTicket(`${t}x`, secret)).toBeNull();
  });

  it("weist fremde Header ab (alg none)", () => {
    const none = Buffer.from(JSON.stringify({ alg: "none", typ: "JWT" })).toString("base64url");
    const [, b] = signTicket(payload, secret).split(".");
    expect(verifyTicket(`${none}.${b}.`, secret)).toBeNull();
  });
});
