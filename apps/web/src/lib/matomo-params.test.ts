import { describe, expect, it } from "vitest";
import { anonymizeIp, clientIp, trackingParams } from "./matomo-params";

describe("trackingParams", () => {
  it("behält Seitenaufruf und Events, verwirft Serverwerte, Browser-Merkmale und Ladezeiten", () => {
    const out = trackingParams(
      new URLSearchParams({
        action_name: "app.wytboard.com/Board",
        url: "https://app.wytboard.com/b/:id",
        e_c: "Board",
        e_a: "Created",
        e_n: "blank",
        token_auth: "geklaut",
        cip: "1.2.3.4",
        idsite: "99",
        uid: "a@b.de",
        cid: "0123456789abcdef",
        _id: "0123456789abcdef",
        cdt: "2020-01-01",
        lat: "1",
        country: "us",
        new_visit: "1",
        rec: "1",
        dimension1: "x",
        res: "1920x1080",
        cookie: "1",
        uadata: "{}",
        pdf: "1",
        pf_net: "10",
        gt_ms: "5",
      }),
    );
    expect([...out.keys()].sort()).toEqual(["action_name", "e_a", "e_c", "e_n", "url"]);
  });

  it("begrenzt Länge und Anzahl", () => {
    expect(trackingParams(new URLSearchParams({ url: "x".repeat(3000) })).size).toBe(0);
    const many = new URLSearchParams();
    for (let i = 0; i < 500; i++) many.append("e_n", String(i));
    expect(trackingParams(many).size).toBe(60);
  });
});

describe("anonymizeIp", () => {
  it("kürzt IPv4 auf /16 und IPv6 auf /48", () => {
    expect(anonymizeIp("203.0.113.77")).toBe("203.0.0.0");
    expect(anonymizeIp("::ffff:203.0.113.77")).toBe("203.0.0.0");
    expect(anonymizeIp("2001:db8:abcd:12::1")).toBe("2001:db8:abcd::");
    expect(anonymizeIp("2001:db8::1")).toBe("2001:db8:0::");
    expect(anonymizeIp("kein-ip")).toBe("");
  });
});

describe("clientIp", () => {
  const trusted = ["10.0.0.0/8", "127.0.0.1", "fc00::/7"];
  it("liest von rechts und überspringt bekannte Proxys", () => {
    expect(clientIp("198.51.100.9, 10.1.2.3", trusted)).toBe("198.51.100.9");
    // Was der Client selbst links davor schreibt, zählt nicht
    expect(clientIp("1.1.1.1, 198.51.100.9, 10.1.2.3", trusted)).toBe("198.51.100.9");
    expect(clientIp("2001:db8::5, fd00::1", trusted)).toBe("2001:db8::5");
  });

  it("leer ohne Header, nur mit Proxys oder bei Unsinn", () => {
    expect(clientIp(null, trusted)).toBe("");
    expect(clientIp("10.0.0.1, 127.0.0.1", trusted)).toBe("");
    expect(clientIp("unbekannt", trusted)).toBe("");
  });
});
