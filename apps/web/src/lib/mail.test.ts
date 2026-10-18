import { describe, expect, it } from "vitest";

process.env.DATABASE_URL ??= "postgres://test:test@localhost:5432/test";
process.env.AUTH_SECRET ??= "test-secret-test-secret-test-secret-xx";
process.env.SYNC_SECRET ??= "test-secret-test-secret-test-secret-xx";

const { buttonMail } = await import("./mail");

describe("buttonMail", () => {
  const base = { heading: "H", intro: "I", button: "B", url: "https://a.test/x", outro: "O" };

  it("ohne Zusatzlink wie bisher", () => {
    const mail = buttonMail(base);
    expect(mail.text).toBe("H\n\nI\n\nhttps://a.test/x\n\nO");
  });

  it("Zusatzlink in HTML (escaped) und Text", () => {
    const mail = buttonMail({
      ...base,
      link: { label: "Passwort <vergessen>", url: "https://a.test/r?a=1&b=2" },
    });
    expect(mail.text).toContain("Passwort <vergessen>: https://a.test/r?a=1&b=2\n\nO");
    expect(mail.html).toContain('href="https://a.test/r?a=1&amp;b=2"');
    expect(mail.html).toContain("Passwort &lt;vergessen&gt;");
  });
});
