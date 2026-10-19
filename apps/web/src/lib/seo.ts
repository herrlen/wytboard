import type { Metadata, MetadataRoute } from "next";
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

/** Vorschaubild für soziale Netzwerke (app/og.png/route.tsx). */
export const OG_IMAGE = { url: "/og.png", width: 1200, height: 630, type: "image/png" } as const;

/**
 * Open Graph und Twitter-Karte einer Seite. Next überschreibt `openGraph` beim Zusammenführen
 * vollständig – jede Seite mit eigenem Titel setzt deshalb alles, inklusive Bild.
 */
export function socialMetadata(options: {
  title: string;
  description: string;
  /** Kanonischer Pfad; ohne (Layout-Vorgabe) kein og:url */
  path?: string;
  locale: string;
  imageAlt: string;
}): Pick<Metadata, "openGraph" | "twitter"> {
  const image = { ...OG_IMAGE, alt: options.imageAlt };
  return {
    openGraph: {
      type: "website",
      locale: options.locale === "en" ? "en_GB" : "de_DE",
      siteName: "wytboard",
      ...(options.path ? { url: options.path } : {}),
      title: options.title,
      description: options.description,
      images: [image],
    },
    twitter: {
      card: "summary_large_image",
      title: options.title,
      description: options.description,
      images: [image],
    },
  };
}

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

const xmlEscape = (value: string) =>
  value.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");

/** sitemap.xml (nur Marketing-Domain, app/sitemap.xml/route.ts). */
export function sitemapXml(entries: MetadataRoute.Sitemap): string {
  const urls = entries.map(
    (e) =>
      `<url><loc>${xmlEscape(e.url)}</loc>` +
      (e.changeFrequency ? `<changefreq>${e.changeFrequency}</changefreq>` : "") +
      (e.priority !== undefined ? `<priority>${e.priority}</priority>` : "") +
      `</url>`,
  );
  return `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n${urls.join("\n")}\n</urlset>\n`;
}

/**
 * robots.txt. Marketing-Domain: bis zum Livegang (SITE_INDEXABLE) alles gesperrt, danach offen mit
 * Sitemap. App-Domain: bewusst **nicht** gesperrt – sonst holt Google keine Seite und sieht das
 * `noindex` (X-Robots-Tag, Meta-Robots) nie; gesperrte Adressen können trotzdem im Index landen.
 */
export function robotsTxt(options: { indexable: boolean; isAppHost: boolean; base: string }) {
  if (options.isAppHost) return "User-agent: *\nAllow: /\n";
  if (!options.indexable) return "User-agent: *\nDisallow: /\n";
  return `User-agent: *\nAllow: /\nDisallow: /app/\n\nSitemap: ${new URL("/sitemap.xml", options.base)}\n`;
}
