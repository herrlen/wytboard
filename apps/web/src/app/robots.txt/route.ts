import { env } from "@/lib/env";
import { robotsTxt } from "@/lib/seo";

export const dynamic = "force-dynamic";

/** robots.txt je Host (App-Domain nie indexieren) und je Livegang-Schalter SITE_INDEXABLE. */
export function GET(request: Request) {
  const host = (request.headers.get("host") ?? "").replace(/:\d+$/, "").toLowerCase();
  const isAppHost = host === new URL(env.APP_URL).hostname.toLowerCase();
  return new Response(
    robotsTxt({ indexable: env.SITE_INDEXABLE, isAppHost, base: env.MARKETING_URL }),
    {
      headers: {
        "Content-Type": "text/plain; charset=utf-8",
        "Cache-Control": "public, max-age=3600",
      },
    },
  );
}
