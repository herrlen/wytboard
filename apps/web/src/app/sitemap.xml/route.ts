import { env } from "@/lib/env";
import { isAppHost } from "@/lib/host-routing";
import { sitemapEntries, sitemapXml } from "@/lib/seo";

export const dynamic = "force-dynamic";

/** Sitemap nur auf der Marketing-Domain; die App-Domain antwortet 404 (und bleibt noindex). */
export function GET(request: Request) {
  if (isAppHost(request.headers.get("host"), env.APP_URL)) {
    return new Response("Not Found", {
      status: 404,
      headers: { "Content-Type": "text/plain; charset=utf-8", "X-Robots-Tag": "noindex, nofollow" },
    });
  }
  return new Response(sitemapXml(sitemapEntries(env.MARKETING_URL)), {
    headers: {
      "Content-Type": "application/xml; charset=utf-8",
      "Cache-Control": "public, max-age=3600",
    },
  });
}
