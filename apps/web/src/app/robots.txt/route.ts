import { env } from "@/lib/env";
import { isAppHost } from "@/lib/host-routing";
import { robotsTxt } from "@/lib/seo";

export const dynamic = "force-dynamic";

/**
 * robots.txt je Host und Livegang-Schalter SITE_INDEXABLE. Die App-Domain sperrt nicht, sondern
 * schickt noindex (lib/seo.ts).
 */
export function GET(request: Request) {
  const app = isAppHost(request.headers.get("host"), env.APP_URL);
  return new Response(
    robotsTxt({ indexable: env.SITE_INDEXABLE, isAppHost: app, base: env.MARKETING_URL }),
    {
      headers: {
        "Content-Type": "text/plain; charset=utf-8",
        "Cache-Control": "public, max-age=3600",
        ...(app ? { "X-Robots-Tag": "noindex, nofollow" } : {}),
      },
    },
  );
}
