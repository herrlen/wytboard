import {
  EMPTY_SESSION,
  timerRemaining,
  type SessionCommand,
  type SessionEvent,
  type SessionServerMessage,
  type SessionState,
} from "@wytboard/shared";
import { useCallback, useSyncExternalStore } from "react";

export interface SessionSnapshot {
  state: SessionState;
  /** Eigene Punkte im laufenden Voting je Form */
  myVotes: Readonly<Record<string, number>>;
  /** Serverzeit − Clientzeit (ms), für den Timer */
  offset: number;
}

const EMPTY: SessionSnapshot = { state: EMPTY_SESSION, myVotes: {}, offset: 0 };

/**
 * Workshop-Zustand im Browser (Sitzungskanal, Sprint 5a): hält den letzten Stand vom Server,
 * verteilt flüchtige Ereignisse (Reaktionen, „Alle zu mir“) und schickt Befehle über den Provider.
 */
export class SessionClient {
  private snapshot: SessionSnapshot = EMPTY;
  private readonly listeners = new Set<() => void>();
  private readonly eventListeners = new Set<(event: SessionEvent) => void>();

  constructor(private readonly sendCommand: (command: SessionCommand) => boolean) {}

  /** Vom Provider: Nachricht vom Server */
  readonly receive = (message: SessionServerMessage) => {
    if (message.t === "event") {
      for (const l of this.eventListeners) l(message.event);
      return;
    }
    this.snapshot = {
      state: message.state,
      myVotes: message.myVotes,
      offset: message.serverNow - Date.now(),
    };
    for (const l of this.listeners) l();
  };

  send(command: SessionCommand): boolean {
    return this.sendCommand(command);
  }

  getSnapshot = (): SessionSnapshot => this.snapshot;

  subscribe = (listener: () => void): (() => void) => {
    this.listeners.add(listener);
    return () => this.listeners.delete(listener);
  };

  onEvent(listener: (event: SessionEvent) => void): () => void {
    this.eventListeners.add(listener);
    return () => this.eventListeners.delete(listener);
  }

  /** Restzeit des Timers jetzt (ms) oder null ohne Timer */
  timerRemaining(): number | null {
    const { timer } = this.snapshot.state;
    return timer ? timerRemaining(timer, Date.now(), this.snapshot.offset) : null;
  }

  destroy(): void {
    this.listeners.clear();
    this.eventListeners.clear();
  }
}

const noop = () => () => {};

/** Workshop-Zustand für React (leer ohne Verbindung, z. B. im Benchmark). */
export function useSession(session: SessionClient | null): SessionSnapshot {
  const subscribe = useCallback(
    (cb: () => void) => (session ? session.subscribe(cb) : noop()),
    [session],
  );
  const get = useCallback(() => session?.getSnapshot() ?? EMPTY, [session]);
  return useSyncExternalStore(subscribe, get, () => EMPTY);
}

/** mm:ss (bzw. h:mm:ss) für den Countdown */
export function formatCountdown(ms: number): string {
  const total = Math.ceil(ms / 1000);
  const h = Math.floor(total / 3600);
  const m = Math.floor((total % 3600) / 60);
  const s = total % 60;
  const mm = h > 0 ? String(m).padStart(2, "0") : String(m);
  return `${h > 0 ? `${h}:` : ""}${mm}:${String(s).padStart(2, "0")}`;
}
