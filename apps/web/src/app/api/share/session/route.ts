import { z } from "zod";
import { jsonError, readJson, SHARE_COOKIE, shareLinkFor } from "@/lib/api-authz";
import { env } from "@/lib/env";

export const dynamic = "force-dynamic";

/** 12 Stunden – danach öffnet der Gast den Link einfach erneut. */
const MAX_AGE = 12 * 60 * 60;

/**
 * Gast öffnet einen Share-Link: Das Token kommt als httpOnly-Cookie, damit Bilder und das erste
 * Laden des Boards ohne Token in der URL funktionieren.
 */
export async function POST(request: Request) {
  const body = z
    .object({ token: z.string().min(1).max(200) })
    .safeParse(await readJson(request, 4096));
  if (!body.success) return jsonError(400, "invalid");
  const found = await shareLinkFor(body.data.token);
  if (!found) return jsonError(404, "not_found");
  const secure = env.APP_URL.startsWith("https://");
  const cookie = [
    `${SHARE_COOKIE}=${body.data.token}`,
    "Path=/",
    "HttpOnly",
    "SameSite=Lax",
    `Max-Age=${MAX_AGE}`,
    secure ? "Secure" : "",
  ]
    .filter(Boolean)
    .join("; ");
  return Response.json(
    { boardId: found.board.id, role: found.link.role },
    { headers: { "Set-Cookie": cookie, "Cache-Control": "no-store" } },
  );
}
