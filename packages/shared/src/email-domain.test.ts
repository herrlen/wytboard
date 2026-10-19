import { describe, expect, it } from "vitest";
import { companyDomain, emailDomain, isCompanyEmail, isFreemailDomain } from "./email-domain.js";
import { FREEMAIL_DOMAIN_LIST } from "./freemail-domains.js";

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

  it("kennt Länder-Varianten großer Anbieter und Wegwerf-Dienste", () => {
    for (const domain of [
      "hotmail.co.uk",
      "hotmail.fr",
      "outlook.es",
      "live.nl",
      "yahoo.co.jp",
      "yahoo.com.br",
      "gmx.at",
      "gmx.co.uk",
      "aol.co.uk",
      "proton.ch",
      "yandex.com.tr",
      "zohomail.eu",
      "email.com",
      "mail.ru",
      "sharklasers.com",
      "10minutemail.de",
      "trash-mail.com",
    ]) {
      expect(isFreemailDomain(domain), domain).toBe(true);
    }
  });

  it("die gepflegte Liste ist sauber: klein, gültig, ohne Doppelte", () => {
    expect(FREEMAIL_DOMAIN_LIST.length).toBeGreaterThan(500);
    expect(new Set(FREEMAIL_DOMAIN_LIST).size).toBe(FREEMAIL_DOMAIN_LIST.length);
    for (const domain of FREEMAIL_DOMAIN_LIST) {
      expect(emailDomain(`x@${domain}`), domain).toBe(domain);
    }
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

describe("isCompanyEmail", () => {
  it("nur gültige Adressen ohne Freemail-Domain", () => {
    expect(isCompanyEmail("anna@firma.de")).toBe(true);
    expect(isCompanyEmail("Anna@Sub.Firma.DE")).toBe(true);
    for (const bad of ["anna@gmail.com", "a@mail.gmx.de", "x@web.de", "kaputt", "a@localhost"])
      expect(isCompanyEmail(bad)).toBe(false);
  });
});
