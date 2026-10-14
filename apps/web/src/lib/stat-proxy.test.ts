import { describe, expect, it } from "vitest";
import { resolveHost } from "./host-routing";
import {
  clientIpFromHeaders,
  isStatFile,
  truncateIp,
  upstreamHeaders,
  upstreamUrl,
} from "./stat-proxy";

describe("truncateIp", () => {
  it("kürzt IPv4 um zwei Bytes", () => {
    expect(truncateIp("203.0.113.42")).toBe("203.0.0.0");
    expect(truncateIp(" 10.1.2.3 ")).toBe("10.1.0.0");
  });

  it("kürzt IPv6 auf die ersten 48 Bit", () => {
    expect(truncateIp("2001:db8:85a3:8d3:1319:8a2e:370:7348")).toBe("2001:db8:85a3::");
    expect(truncateIp("2001:0db8::1")).toBe("2001:db8:0::");
    expect(truncateIp("::1")).toBe("0:0:0::");
  });

  it("behandelt IPv4 in IPv6-Schreibweise wie IPv4", () => {
    expect(truncateIp("::ffff:198.51.100.7")).toBe("198.51.0.0");
  });

  it("gibt bei Unsinn nichts weiter", () => {
    expect(truncateIp("")).toBeNull();
    expect(truncateIp("unknown")).toBeNull();
    expect(truncateIp("300.1.1.1")).toBeNull();
  });
});

describe("clientIpFromHeaders", () => {
  it("nimmt die erste Adresse aus X-Forwarded-For", () => {
    const headers = new Headers({ "x-forwarded-for": "198.51.100.7, 10.0.0.1" });
    expect(clientIpFromHeaders(headers)).toBe("198.51.0.0");
  });

  it("fällt auf X-Real-IP zurück", () => {
    expect(clientIpFromHeaders(new Headers({ "x-real-ip": "198.51.100.7" }))).toBe("198.51.0.0");
    expect(clientIpFromHeaders(new Headers())).toBeNull();
  });
});

describe("upstreamHeaders", () => {
  it("reicht weder Cookies noch Referrer noch die volle IP weiter", () => {
    const out = upstreamHeaders(
      new Headers({
        cookie: "session=geheim",
        referer: "https://wytboard.com/vorlagen",
        "x-forwarded-for": "198.51.100.7",
        "user-agent": "Test/1.0",
        "accept-language": "de-DE",
      }),
    );
    expect(out.get("cookie")).toBeNull();
    expect(out.get("referer")).toBeNull();
    expect(out.get("x-forwarded-for")).toBe("198.51.0.0");
    expect(out.get("user-agent")).toBe("Test/1.0");
    expect(out.get("accept-language")).toBe("de-DE");
  });
});

describe("Dateien und Ziel", () => {
  it("kennt nur m.js und m.php", () => {
    expect(isStatFile("m.js")).toBe(true);
    expect(isStatFile("m.php")).toBe(true);
    expect(isStatFile("index.php")).toBe(false);
    expect(isStatFile("..")).toBe(false);
    expect(isStatFile("constructor")).toBe(false);
  });

  it("baut die Matomo-Adresse mit unveränderter Query", () => {
    expect(upstreamUrl("https://stat.example.de", "m.php", "?idsite=3&rec=1")).toBe(
      "https://stat.example.de/matomo.php?idsite=3&rec=1",
    );
    expect(upstreamUrl("https://example.de/matomo/", "m.js", "")).toBe(
      "https://example.de/matomo/matomo.js",
    );
  });

  it("gibt es auf der App-Domain nicht (dort wird nach /app umgeschrieben)", () => {
    expect(resolveHost("app.wytboard.com", "/stat/m.js", "https://app.wytboard.com")).toEqual({
      type: "rewrite",
      pathname: "/app/stat/m.js",
    });
    expect(resolveHost("wytboard.com", "/stat/m.js", "https://app.wytboard.com")).toEqual({
      type: "next",
    });
  });
});
