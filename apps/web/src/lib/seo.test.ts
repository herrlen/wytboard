import { TEMPLATES } from "@wytboard/templates";
import { describe, expect, it } from "vitest";
import { MARKETING_PATHS, robotsTxt, sitemapEntries } from "./seo";

describe("SEO", () => {
  it("Sitemap enthält alle öffentlichen Seiten und Vorlagen mit absoluter Adresse", () => {
    const urls = sitemapEntries("https://wytboard.com").map((e) => e.url);
    expect(urls).toHaveLength(MARKETING_PATHS.length + TEMPLATES.length);
    expect(urls).toContain("https://wytboard.com/vorlagen/retro");
    expect(urls).toContain("https://wytboard.com/miro-alternative");
    expect(urls.every((u) => u.startsWith("https://wytboard.com/"))).toBe(true);
  });

  it("robots.txt sperrt vor dem Livegang und auf der App-Domain alles", () => {
    const base = "https://wytboard.com";
    expect(robotsTxt({ indexable: false, isAppHost: false, base })).toContain("Disallow: /\n");
    expect(robotsTxt({ indexable: true, isAppHost: true, base })).toContain("Disallow: /\n");
    const open = robotsTxt({ indexable: true, isAppHost: false, base });
    expect(open).toContain("Allow: /");
    expect(open).toContain("Sitemap: https://wytboard.com/sitemap.xml");
  });
});
