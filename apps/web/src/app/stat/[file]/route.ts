import { env } from "@/lib/env";
import { isStatFile, upstreamHeaders, upstreamUrl } from "@/lib/stat-proxy";

export const dynamic = "force-dynamic";

const TIMEOUT_MS = 5000;
/** Tracking-Anfragen sind klein; größere Körper werden nicht weitergereicht. */
const MAX_BODY_BYTES = 8 * 1024;

const notFound = () => new Response(null, { status: 404 });

/**
 * /stat/m.js und /stat/m.php → Matomo (Sprint 7b). Nur auf wytboard.com: Auf der App-Domain
 * schreibt der Proxy (src/proxy.ts) alles nach /app/… um, dort gibt es diese Route nicht.
 */
async function forward(request: Request, file: string): Promise<Response> {
  if (!env.MATOMO_URL || !env.MATOMO_SITE_ID || !isStatFile(file)) return notFound();
  if (request.method === "POST" && file !== "m.php") return notFound();

  let body: ArrayBuffer | undefined;
  if (request.method === "POST") {
    body = await request.arrayBuffer();
    if (body.byteLength > MAX_BODY_BYTES) return new Response(null, { status: 413 });
  }

  const search = new URL(request.url).search;
  try {
    const upstream = await fetch(upstreamUrl(env.MATOMO_URL, file, search), {
      method: request.method,
      headers: upstreamHeaders(request.headers),
      body,
      redirect: "manual",
      cache: "no-store",
      signal: AbortSignal.timeout(TIMEOUT_MS),
    });
    if (!upstream.ok) {
      console.warn(`Statistik: Matomo antwortet ${upstream.status}`);
      return new Response(null, { status: 502 });
    }
    const headers = new Headers({
      "Content-Type": upstream.headers.get("content-type") ?? "application/octet-stream",
      "Cache-Control": file === "m.js" ? "public, max-age=86400" : "no-store",
    });
    return new Response(upstream.body, { status: upstream.status, headers });
  } catch {
    console.warn("Statistik: Matomo nicht erreichbar");
    return new Response(null, { status: 502 });
  }
}

type Context = { params: Promise<{ file: string }> };

export async function GET(request: Request, { params }: Context) {
  return forward(request, (await params).file);
}

export async function POST(request: Request, { params }: Context) {
  return forward(request, (await params).file);
}
