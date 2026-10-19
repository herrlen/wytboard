import { TEMPLATES } from "@wytboard/templates";
import { describe, expect, it } from "vitest";
import {
  MARKETING_PATHS,
  OG_IMAGE,
  robotsTxt,
  sitemapEntries,
  sitemapXml,
  socialMetadata,
} from "./seo";

describe("SEO", () => {
  it("Sitemap enthält alle öffentlichen Seiten und Vorlagen mit absoluter Adresse", () => {
    const urls = sitemapEntries("https://wytboard.com").map((e) => e.url);
    expect(urls).toHaveLength(MARKETING_PATHS.length + TEMPLATES.length);
    expect(urls).toContain("https://wytboard.com/vorlagen/retro");
    expect(urls).toContain("https://wytboard.com/miro-alternative");
    expect(urls.every((u) => u.startsWith("https://wytboard.com/"))).toBe(true);
  });

  it("robots.txt sperrt die Marketing-Domain bis zum Livegang, danach offen mit Sitemap", () => {
    const base = "https://wytboard.com";
    expect(robotsTxt({ indexable: false, isAppHost: false, base })).toBe(
      "User-agent: *\nDisallow: /\n",
    );
    const open = robotsTxt({ indexable: true, isAppHost: false, base });
    expect(open).toContain("Allow: /\n");
    expect(open).toContain("Sitemap: https://wytboard.com/sitemap.xml");
    expect(open).not.toMatch(/Disallow: \/\n/);
  });

  it("robots.txt der App-Domain sperrt nie (sonst sieht Google das noindex nicht)", () => {
    const base = "https://wytboard.com";
    for (const indexable of [true, false]) {
      const txt = robotsTxt({ indexable, isAppHost: true, base });
      expect(txt).toBe("User-agent: *\nAllow: /\n");
      expect(txt).not.toContain("Disallow");
      expect(txt).not.toContain("Sitemap");
    }
  });

  it("sitemap.xml: gültiges XML nur mit Marketing-Seiten", () => {
    const xml = sitemapXml(sitemapEntries("https://wytboard.com"));
    expect(xml.startsWith('<?xml version="1.0" encoding="UTF-8"?>')).toBe(true);
    expect(xml).toContain("<loc>https://wytboard.com/vorlagen/retro</loc>");
    expect(xml.match(/<url>/g)).toHaveLength(MARKETING_PATHS.length + TEMPLATES.length);
    expect(xml).not.toContain("app.");
    expect(sitemapXml([{ url: "https://x.test/?a=1&b=2" }])).toContain("a=1&amp;b=2");
  });
});

describe("socialMetadata", () => {
  it("Open Graph und Twitter-Karte mit Vorschaubild, og:url nur mit Pfad", () => {
    const meta = socialMetadata({
      title: "T",
      description: "D",
      path: "/vorlagen",
      locale: "de",
      imageAlt: "A",
    });
    expect(meta.openGraph).toMatchObject({
      url: "/vorlagen",
      locale: "de_DE",
      images: [{ ...OG_IMAGE, alt: "A" }],
    });
    expect(meta.twitter).toMatchObject({ card: "summary_large_image", title: "T" });
    const fallback = socialMetadata({ title: "T", description: "D", locale: "en", imageAlt: "A" });
    expect(fallback.openGraph).not.toHaveProperty("url");
    expect(fallback.openGraph).toMatchObject({ locale: "en_GB" });
  });

  it("AGB und AVV stehen in der Sitemap", () => {
    expect(MARKETING_PATHS).toContain("/agb");
    expect(MARKETING_PATHS).toContain("/avv");
  });
});
