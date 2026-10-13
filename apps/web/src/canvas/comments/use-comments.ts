import { useCallback, useEffect, useMemo, useSyncExternalStore } from "react";
import type { SessionClient } from "../session";
import { CommentsClient, type CommentsSnapshot } from "./comments-client";

const EMPTY: CommentsSnapshot = { comments: [], canComment: false, people: [], loaded: false };

/**
 * Kommentare eines Boards: einmal laden, bei „comments.changed“ aus dem Sitzungskanal und nach
 * dem Wiederverbinden neu laden; eigene Änderungen stoßen die anderen an.
 */
export function useComments(
  boardId: string,
  guest: { id: string; name: string } | undefined,
  session: SessionClient | null,
  enabled: boolean,
): { client: CommentsClient | null; snapshot: CommentsSnapshot } {
  const client = useMemo(
    () =>
      enabled
        ? new CommentsClient(boardId, guest, () => session?.send({ t: "comments.changed" }))
        : null,
    // Gast und Board sind für die Lebensdauer der Seite fest
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [boardId, session, enabled],
  );

  useEffect(() => {
    if (!client) return;
    void client.reload();
    const off = session?.onEvent((event) => {
      if (event.t === "comments.changed") void client.reload();
    });
    // Nach Verbindungsabbruch verpasste Hinweise nachholen
    const onOnline = () => void client.reload();
    window.addEventListener("online", onOnline);
    return () => {
      off?.();
      window.removeEventListener("online", onOnline);
      client.destroy();
    };
  }, [client, session]);

  const subscribe = useCallback(
    (cb: () => void) => (client ? client.subscribe(cb) : () => {}),
    [client],
  );
  const get = useCallback(() => client?.getSnapshot() ?? EMPTY, [client]);
  const snapshot = useSyncExternalStore(subscribe, get, () => EMPTY);
  return { client, snapshot };
}
