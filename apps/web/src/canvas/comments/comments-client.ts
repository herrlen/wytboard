import type { CommentView } from "@wytboard/shared";

export interface Person {
  id: string;
  name: string;
}

export interface CommentsSnapshot {
  comments: readonly CommentView[];
  canComment: boolean;
  people: readonly Person[];
  loaded: boolean;
}

export type CommentError = "rate_limited" | "limit" | "failed";

const EMPTY: CommentsSnapshot = { comments: [], canComment: false, people: [], loaded: false };

/**
 * Kommentare eines Boards im Browser: lädt über die API, schreibt über die API und stößt die
 * anderen über den Sitzungskanal zum Neuladen an (`notify`). Gäste schicken ihre Kennung mit.
 */
export class CommentsClient {
  private snapshot: CommentsSnapshot = EMPTY;
  private readonly listeners = new Set<() => void>();
  private loading: Promise<void> | null = null;
  private again = false;

  constructor(
    private readonly boardId: string,
    private readonly guest: { id: string; name: string } | undefined,
    private readonly notify: () => void,
  ) {}

  getSnapshot = (): CommentsSnapshot => this.snapshot;

  subscribe = (listener: () => void): (() => void) => {
    this.listeners.add(listener);
    return () => this.listeners.delete(listener);
  };

  private headers(json = false): HeadersInit {
    const headers: Record<string, string> = {};
    if (json) headers["Content-Type"] = "application/json";
    if (this.guest) {
      headers["x-wyt-guest"] = this.guest.id;
      headers["x-wyt-guest-name"] = encodeURIComponent(this.guest.name);
    }
    return headers;
  }

  /** Neu laden; während eines Ladevorgangs angestoßene Aufrufe laden danach noch einmal. */
  reload = (): Promise<void> => {
    if (this.loading) {
      this.again = true;
      return this.loading;
    }
    this.loading = (async () => {
      try {
        const res = await fetch(`/api/boards/${this.boardId}/comments`, {
          headers: this.headers(),
          cache: "no-store",
        });
        if (!res.ok) return;
        const data = (await res.json()) as Omit<CommentsSnapshot, "loaded">;
        this.snapshot = { ...data, loaded: true };
        for (const l of this.listeners) l();
      } catch {
        // Offline: alter Stand bleibt
      } finally {
        this.loading = null;
        if (this.again) {
          this.again = false;
          void this.reload();
        }
      }
    })();
    return this.loading;
  };

  private async send(path: string, init: RequestInit): Promise<CommentError | null | string> {
    let res: Response;
    try {
      res = await fetch(`/api/boards/${this.boardId}/comments${path}`, {
        ...init,
        headers: this.headers(init.body !== undefined),
      });
    } catch {
      return "failed";
    }
    if (res.status === 429) return "rate_limited";
    if (res.status === 409) return "limit";
    if (!res.ok) return "failed";
    await this.reload();
    this.notify();
    if (res.status === 201) return ((await res.json()) as { id: string }).id;
    return null;
  }

  /** Neuer Thread bzw. Antwort. Liefert die neue ID oder einen Fehler. */
  async create(input: {
    threadId?: string;
    shapeId?: string;
    x: number;
    y: number;
    body: string;
  }): Promise<{ id: string } | { error: CommentError }> {
    const result = await this.send("", { method: "POST", body: JSON.stringify(input) });
    if (result === "rate_limited" || result === "limit" || result === "failed" || !result) {
      return { error: (result as CommentError | null) ?? "failed" };
    }
    return { id: result };
  }

  async edit(id: string, body: string): Promise<CommentError | null> {
    return (await this.send(`/${id}`, {
      method: "PATCH",
      body: JSON.stringify({ body }),
    })) as CommentError | null;
  }

  async resolve(id: string, resolved: boolean): Promise<CommentError | null> {
    return (await this.send(`/${id}`, {
      method: "PATCH",
      body: JSON.stringify({ resolved }),
    })) as CommentError | null;
  }

  async remove(id: string): Promise<CommentError | null> {
    return (await this.send(`/${id}`, { method: "DELETE" })) as CommentError | null;
  }

  destroy(): void {
    this.listeners.clear();
  }
}

/** Ein Thread: Beginn plus Antworten (älteste zuerst) */
export interface Thread {
  root: CommentView;
  replies: CommentView[];
}

export function threadsOf(comments: readonly CommentView[]): Thread[] {
  const byId = new Map<string, Thread>();
  for (const c of comments) if (!c.threadId) byId.set(c.id, { root: c, replies: [] });
  for (const c of comments) if (c.threadId) byId.get(c.threadId)?.replies.push(c);
  return [...byId.values()];
}

/**
 * Im Eingabefeld stehen Erwähnungen als „@Name“; beim Senden werden die gewählten Personen zu
 * `@[Name](id)`. Längere Namen zuerst, damit „@Bea Berg“ vor „@Bea“ greift.
 */
export function encodeMentions(text: string, chosen: readonly Person[]): string {
  const unique = [...new Map(chosen.map((p) => [p.id, p])).values()].sort(
    (a, b) => b.name.length - a.name.length,
  );
  let out = text;
  for (const p of unique) {
    const name = p.name.replace(/[\]\n]/g, "");
    out = out.split(`@${p.name}`).join(`@[${name}](${p.id})`);
  }
  return out;
}

/** Gegenrichtung zum Bearbeiten: `@[Name](id)` → „@Name“ plus Liste der Personen. */
export function decodeMentions(body: string): { text: string; people: Person[] } {
  const people: Person[] = [];
  const text = body.replace(/@\[([^\]\n]{1,80})\]\(([A-Za-z0-9_-]{1,64})\)/g, (_m, name, id) => {
    people.push({ id, name });
    return `@${name}`;
  });
  return { text, people };
}
