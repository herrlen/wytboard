import type { MetadataRoute } from "next";
import { env } from "@/lib/env";
import { sitemapEntries } from "@/lib/seo";

export const dynamic = "force-dynamic";

export default function sitemap(): MetadataRoute.Sitemap {
  return sitemapEntries(env.MARKETING_URL);
}
