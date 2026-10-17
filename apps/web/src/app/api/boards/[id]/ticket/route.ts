import { z } from "zod";
import { signTicket } from "@wytboard/shared/ticket";
import { boardAccess, guestIdFromCookie, jsonError, shareAccess } from "@/lib/api-authz";
import { getT } from "@/i18n/server";
import { env } from "@/lib/env";

export const dynamic = "force-dynamic";

const guestNameSchema = z.string().trim().min(1).max(40);

/**
 * Kurzlebiges Sync-Ticket (60 s) für den WebSocket-Server (KONZEPT §4.5). Mitglieder bekommen
 * ihre effektive Board-Rolle, Gäste die Rolle ihres Share-Links. Bei jedem Neuverbinden holt der
 * Client ein frisches Ticket – widerrufene Links verlieren so spätestens nach 60 s den Zugang.
 */
export async function GET(request: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const access = await boardAccess(id);
  if (access.ok) {
    const ticket = signTicket(
      {
        boardId: access.board.id,
        workspaceId: access.workspace.id,
        role: access.boardRole,
        sub: access.user.id,
        name: access.user.name || (await getT())("board.memberFallback"),
      },
      env.SYNC_SECRET,
    );
    return Response.json(
      { ticket, role: access.boardRole },
      { headers: { "Cache-Control": "no-store" } },
    );
  }

  const share = await shareAccess(id);
  if (!share) return access.response;
  // Kennung nur aus dem signierten Cookie (POST /api/share/session), der Name vom Gast
  const guestId = await guestIdFromCookie();
  const name = guestNameSchema.safeParse(new URL(request.url).searchParams.get("name"));
  if (!guestId || !name.success) return jsonError(400, "invalid_guest");
  const ticket = signTicket(
    {
      boardId: share.board.id,
      workspaceId: share.link.workspaceId,
      role: share.boardRole,
      sub: `guest:${guestId}`,
      name: name.data,
      shareLinkId: share.link.id,
    },
    env.SYNC_SECRET,
  );
  return Response.json(
    { ticket, role: share.boardRole },
    { headers: { "Cache-Control": "no-store" } },
  );
}
