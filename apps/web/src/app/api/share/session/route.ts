import { z } from "zod";
import {
  guestIdFromCookie,
  jsonError,
  readJson,
  SHARE_COOKIE,
  shareLinkFor,
} from "@/lib/api-authz";
import { env } from "@/lib/env";
import { GUEST_COOKIE, GUEST_COOKIE_MAX_AGE, newGuestId, signGuestId } from "@/lib/guest-id";

export const dynamic = "force-dynamic";

/** 12 Stunden – danach öffnet der Gast den Link einfach erneut. */
const MAX_AGE = 12 * 60 * 60;

function cookie(name: string, value: string, maxAge: number, secure: boolean): string {
  return [`${name}=${value}`, "Path=/", "HttpOnly", "SameSite=Lax", `Max-Age=${maxAge}`]
    .concat(secure ? ["Secure"] : [])
    .join("; ");
}

/**
 * Gast öffnet einen Share-Link: Das Token kommt als httpOnly-Cookie, damit Bilder und das erste
 * Laden des Boards ohne Token in der URL funktionieren. Dazu die vom Server vergebene, signierte
 * Gast-Kennung (bleibt, solange das Cookie gültig ist) – der Browser kann sie nicht selbst wählen.
 */
export async function POST(request: Request) {
  const body = z
    .object({ token: z.string().min(1).max(200) })
    .safeParse(await readJson(request, 4096));
  if (!body.success) return jsonError(400, "invalid");
  const found = await shareLinkFor(body.data.token);
  if (!found) return jsonError(404, "not_found");
  const secure = env.APP_URL.startsWith("https://");
  const guestId = (await guestIdFromCookie()) ?? newGuestId();
  const headers = new Headers({ "Cache-Control": "no-store" });
  headers.append("Set-Cookie", cookie(SHARE_COOKIE, body.data.token, MAX_AGE, secure));
  headers.append(
    "Set-Cookie",
    cookie(GUEST_COOKIE, signGuestId(guestId, env.AUTH_SECRET), GUEST_COOKIE_MAX_AGE, secure),
  );
  return Response.json({ boardId: found.board.id, role: found.link.role, guestId }, { headers });
}
