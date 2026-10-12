import type { Editor, LocalPresence, PeerPresence, ViewCenter } from "@wytboard/canvas";
import type { SyncProvider } from "./sync-provider";
import { readPresenceColor } from "./theme";

/** Höchstens so oft geht die eigene Präsenz raus (20 Hz) */
const THROTTLE_MS = 50;

export interface PresenceUser {
  id: string;
  name: string;
  /** 1..8 – Farbe kommt beim Empfänger aus dessen Design-Tokens (hell/dunkel) */
  color: number;
}

interface AwarenessState extends Partial<LocalPresence> {
  user?: PresenceUser;
}

/** Eine andere Person auf dem Board (für Avatare in der Topbar). */
export interface Peer {
  clientId: number;
  user: PresenceUser;
  view: ViewCenter | null;
}

/**
 * Verbindet die Engine mit der Yjs-Awareness: eigene Präsenz rausschicken (gedrosselt), fremde
 * Präsenzen in die Engine geben und für die Topbar bereitstellen. Folgen-Modus: Die Sicht der
 * verfolgten Person wird übernommen, bis man selbst klickt oder scrollt.
 */
export class PresenceBinding {
  private pending: LocalPresence | null = null;
  private timer: ReturnType<typeof setTimeout> | null = null;
  private peers: Peer[] = [];
  private following: number | null = null;
  private readonly listeners = new Set<() => void>();

  constructor(
    private readonly provider: SyncProvider,
    private readonly user: PresenceUser,
  ) {
    provider.awareness.setLocalState({ user });
    provider.awareness.on("change", this.onChange);
  }

  private editor: Editor | null = null;

  attach(editor: Editor): void {
    this.editor = editor;
    this.onChange();
  }

  /** Vom Editor (onPresence): gedrosselt in die Awareness schreiben. */
  readonly publish = (presence: LocalPresence) => {
    this.pending = presence;
    if (this.timer) return;
    this.timer = setTimeout(() => {
      this.timer = null;
      if (!this.pending) return;
      const { cursor, selection, view } = this.pending;
      this.provider.awareness.setLocalState({
        user: this.user,
        cursor,
        selection: [...selection],
        view,
      } satisfies AwarenessState);
      this.pending = null;
    }, THROTTLE_MS);
  };

  subscribe(listener: () => void): () => void {
    this.listeners.add(listener);
    return () => this.listeners.delete(listener);
  }

  getPeers(): Peer[] {
    return this.peers;
  }

  getFollowing(): number | null {
    return this.following;
  }

  follow(clientId: number | null): void {
    this.following = clientId;
    this.applyFollow();
    for (const l of this.listeners) l();
  }

  /** Eigene Eingabe beendet das Folgen. */
  readonly stopFollowing = () => {
    if (this.following !== null) this.follow(null);
  };

  private applyFollow(): void {
    if (this.following === null) return;
    const peer = this.peers.find((p) => p.clientId === this.following);
    if (!peer) return this.follow(null);
    if (peer.view) this.editor?.followView(peer.view);
  }

  private readonly onChange = () => {
    const own = this.provider.awareness.clientID;
    const peers: Peer[] = [];
    const drawn: PeerPresence[] = [];
    this.provider.awareness.getStates().forEach((raw, clientId) => {
      const state = raw as AwarenessState;
      if (clientId === own || !state.user) return;
      peers.push({ clientId, user: state.user, view: state.view ?? null });
      drawn.push({
        id: clientId,
        name: state.user.name,
        color: readPresenceColor(state.user.color),
        cursor: state.cursor ?? null,
        selection: state.selection ?? [],
      });
    });
    this.peers = peers;
    this.editor?.setPeers(drawn);
    this.applyFollow();
    for (const l of this.listeners) l();
  };

  destroy(): void {
    if (this.timer) clearTimeout(this.timer);
    this.provider.awareness.off("change", this.onChange);
    this.listeners.clear();
    this.editor = null;
  }
}
