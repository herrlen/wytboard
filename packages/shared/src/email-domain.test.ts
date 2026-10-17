import { describe, expect, it } from "vitest";
import { companyDomain, emailDomain, isFreemailDomain } from "./email-domain.js";

describe("emailDomain", () => {
  it("liefert die Domain klein geschrieben", () => {
    expect(emailDomain("Anna@Firma.DE")).toBe("firma.de");
    expect(emailDomain("  a@sub.firma.de. ")).toBe("sub.firma.de");
  });

  it("lehnt ungültige Adressen ab", () => {
    for (const bad of ["", "firma.de", "@firma.de", "a@", "a@localhost", "a@-x.de", "a@x..de"])
      expect(emailDomain(bad)).toBeNull();
  });
});

describe("isFreemailDomain", () => {
  it("erkennt bekannte Anbieter und ihre Subdomains", () => {
    for (const d of [
      "gmail.com",
      "gmx.de",
      "web.de",
      "t-online.de",
      "outlook.com",
      "hotmail.de",
      "yahoo.com",
      "icloud.com",
      "proton.me",
      "mail.gmx.de",
      "GMAIL.COM",
    ])
      expect(isFreemailDomain(d)).toBe(true);
  });

  it("lässt Firmen-Domains durch", () => {
    expect(isFreemailDomain("firma.de")).toBe(false);
    // Nur ganze Labels zählen: „notgmail.com“ ist nicht „gmail.com“
    expect(isFreemailDomain("notgmail.com")).toBe(false);
  });
});

describe("companyDomain", () => {
  it("nur Firmen-Adressen haben eine beanspruchbare Domain", () => {
    expect(companyDomain("len@wytboard.com")).toBe("wytboard.com");
    expect(companyDomain("len@gmail.com")).toBeNull();
    expect(companyDomain("kein-at")).toBeNull();
  });
});
