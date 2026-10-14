import type { MetadataRoute } from "next";
import { TEMPLATES } from "@wytboard/templates";

/** Öffentliche Seiten der Marketing-Domain (Pfade) – für Sitemap und Tests. */
export const MARKETING_PATHS = [
  "/",
  "/vorlagen",
  "/online-whiteboard",
  "/mindmap-online",
  "/kanban-board-online",
  "/flussdiagramm-online",
  "/miro-alternative",
  "/impressum",
  "/datenschutz",
  "/agb",
  "/avv",
] as const;

export function sitemapEntries(base: string): MetadataRoute.Sitemap {
  const url = (path: string) => new URL(path, base).toString();
  return [
    ...MARKETING_PATHS.map((path) => ({
      url: url(path),
      changeFrequency: "weekly" as const,
      priority: path === "/" ? 1 : 0.7,
    })),
    ...TEMPLATES.map((tpl) => ({
      url: url(`/vorlagen/${tpl.slug}`),
      changeFrequency: "monthly" as const,
      priority: 0.6,
    })),
  ];
}

/**
 * robots.txt: Die App-Domain und – bis zum Livegang – die ganze Seite bleiben draußen.
 */
export function robotsTxt(options: { indexable: boolean; isAppHost: boolean; base: string }) {
  if (!options.indexable || options.isAppHost) return "User-agent: *\nDisallow: /\n";
  return `User-agent: *\nAllow: /\nDisallow: /app/\n\nSitemap: ${new URL("/sitemap.xml", options.base)}\n`;
}
